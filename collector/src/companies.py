"""Conservative entity facets derived from original company fields, titles and summaries.

Products are separate entities; related-company counts include their owners and
configured parent organizations, with each article counted once per entity.
"""
import json
import re
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def config():
    return json.loads((Path(__file__).resolve().parents[1] / 'config/companies.json').read_text())


@lru_cache(maxsize=1)
def matchers():
    out = []
    for kind in ('companies', 'products'):
        for entity in config()[kind]:
            for alias in entity['aliases']:
                # ASCII boundaries allow Chinese adjacency, e.g. NVIDIA发布.
                pattern = r'(?<![A-Za-z0-9_])' + re.escape(alias) + r'(?![A-Za-z0-9_])'
                flags = 0 if alias in entity.get('case_sensitive', []) else re.I
                out.append((kind, entity['id'], re.compile(pattern, flags)))
            for pattern in entity.get('patterns', []):
                out.append((kind, entity['id'], re.compile(pattern)))
    return out


def mentions(text, raw=False):
    hits = []
    for kind, eid, pattern in matchers():
        # Historical company fields are structured labels, so case variation is safe.
        regex = re.compile(pattern.pattern, re.I) if raw else pattern
        for match in regex.finditer(text):
            hits.append((match.start(), match.end(), kind, eid))
    selected = []
    for hit in sorted(hits, key=lambda h: (-(h[1] - h[0]), h[0])):
        if not any(hit[0] < other[1] and hit[1] > other[0] for other in selected):
            selected.append(hit)
    return {(kind, eid) for _, _, kind, eid in selected}


def normalize(article):
    cfg = config()
    entities = {e['id']: e for e in cfg['companies']}
    products = {e['id']: e for e in cfg['products']}
    direct, product_ids, evidence, normalized = set(), set(), {}, []
    fields = [('companies', str(value)) for value in article.get('companies', [])]
    fields += [(key, str(article.get(key) or '')) for key in ('title_cn', 'title_original', 'summary_cn', 'rss_summary')]
    for field, text in fields:
        hits = mentions(text, raw=field == 'companies')
        for kind, eid in sorted(hits):
            (direct if kind == 'companies' else product_ids).add(eid)
            evidence.setdefault(eid, [])
            if field not in evidence[eid]:
                evidence[eid].append(field)
        if field == 'companies':
            names = [entities[eid]['name'] for kind, eid in sorted(hits) if kind == 'companies']
            if not hits:
                names = [text]  # Preserve names outside the controlled registry.
            normalized.extend(name for name in names if name not in normalized)
    related = direct | {products[pid]['owner'] for pid in product_ids}
    for eid in list(related):
        seen = {eid}
        while entities[eid].get('parent'):
            eid = entities[eid]['parent']
            if eid in seen:
                raise ValueError('Cyclic company relationship')
            seen.add(eid)
            related.add(eid)
    order = list(entities)
    return {'company_ids': [eid for eid in order if eid in direct],
            'related_company_ids': [eid for eid in order if eid in related],
            'product_ids': [p['id'] for p in cfg['products'] if p['id'] in product_ids],
            'companies_normalized': normalized, 'company_evidence': evidence,
            'company_registry_version': cfg['version']}


def catalog(rows):
    cfg = config()
    companies = []
    for entity in cfg['companies']:
        public = {k: entity[k] for k in ('id', 'name', 'aliases', 'kind', 'parent') if k in entity}
        public.update(count=sum(entity['id'] in a.get('related_company_ids', []) for a in rows),
                      direct_count=sum(entity['id'] in a.get('company_ids', []) for a in rows))
        companies.append(public)
    products = [{k: p[k] for k in ('id', 'name', 'owner')} for p in cfg['products']]
    return companies, products


def topic_groups(rows):
    cfg = config()
    entities = {e['id']: e for e in cfg['companies']}
    groups = []
    for group in cfg['groups']:
        items = []
        for eid in group['ids']:
            entity = entities[eid]
            item = {'name': entity['name'], 'company': eid,
                    'count': sum(eid in a.get('related_company_ids', []) for a in rows)}
            if entity.get('lines'):
                item['lines'] = entity['lines']
            items.append(item)
        groups.append({'category': group['category'], 'dimension': 'company', 'palette_index': 2, 'items': items})
    return groups

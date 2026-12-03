"""Fail visibly on a broken decoder instead of silently downgrading every feed."""
import importlib.metadata


def main():
    try:
        from googlenewsdecoder import gnewsdecoder
        from selectolax.parser import HTMLParser
        assert callable(gnewsdecoder) and HTMLParser
    except ImportError as exc:
        raise SystemExit(f"Google News decoder dependency check failed: {exc}") from exc
    print("COLLECTION_PREFLIGHT_OK", {
        name: importlib.metadata.version(name)
        for name in ("googlenewsdecoder", "selectolax")
    })


if __name__ == "__main__":
    main()

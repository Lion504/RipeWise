"""Create or update the local database: `python -m app.db [--samples]`."""

import argparse

from app.db import database_path, init_db, seed_guides, seed_sample_scans


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--path", help="database file (default: DATABASE_PATH)")
    parser.add_argument(
        "--samples", action="store_true", help="also load mock sample scans"
    )
    args = parser.parse_args()

    path = args.path or database_path()
    conn = init_db(path)
    version = conn.execute("PRAGMA user_version").fetchone()[0]
    guides = seed_guides(conn)
    samples = seed_sample_scans(conn) if args.samples else 0
    conn.close()
    print(
        f"{path}: schema v{version}, {guides} guide version(s) added, "
        f"{samples} sample scan(s) added"
    )


if __name__ == "__main__":
    main()

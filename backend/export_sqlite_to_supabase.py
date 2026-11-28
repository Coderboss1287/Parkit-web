import sqlite3
import json
import os
from pathlib import Path
from datetime import datetime

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "atlas_maps.db"
BACKUP_DIR = BASE_DIR / "backups"
BACKUP_DIR.mkdir(exist_ok=True)

def export_data():
    if not DB_PATH.exists():
        print(f"Error: {DB_PATH} not found.")
        return

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    backup_data = {}
    tables = ["parkit_users", "parkit_listings", "parkit_bookings", "parkit_messages"]

    for table in tables:
        try:
            cur.execute(f"SELECT * FROM {table}")
            rows = [dict(r) for r in cur.fetchall()]
            backup_data[table] = rows
            print(f"Exported {len(rows)} records from {table}")
        except Exception as e:
            print(f"Warning: could not read {table}: {e}")

    # Save JSON backup
    backup_file = BACKUP_DIR / f"atlas_maps_backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
    with open(backup_file, "w", encoding="utf-8") as f:
        json.dump(backup_data, f, indent=2, default=str)
    print(f"Backup saved to: {backup_file}")

    # Generate SQL Migration script for Supabase
    sql_file = BASE_DIR.parent / "supabase" / "seed_from_sqlite.sql"
    sql_file.parent.mkdir(exist_ok=True)

    with open(sql_file, "w", encoding="utf-8") as f:
        f.write("-- =============================================================================\n")
        f.write("-- PARKIT — Initial Data Seed Migrated from SQLite Database\n")
        f.write("-- =============================================================================\n\n")

        # 1. Listings
        f.write("-- 1. PARKIT LISTINGS\n")
        for item in backup_data.get("parkit_listings", []):
            lid = item["id"].replace("'", "''")
            title = (item["title"] or "").replace("'", "''")
            category = (item["category"] or "open").replace("'", "''")
            locality = (item["locality"] or "").replace("'", "''")
            address = (item["address"] or "").replace("'", "''")
            lat = item["lat"]
            lng = item["lng"]
            h_price = item["hourly_price"] or 50.0
            d_price = item["daily_price"] if item["daily_price"] is not None else "NULL"
            m_price = item["monthly_price"] if item["monthly_price"] is not None else "NULL"
            v_types = (item["vehicle_types_json"] or "[]").replace("'", "''")
            covered = "true" if item["is_covered"] else "false"
            cctv = "true" if item["has_cctv"] else "false"
            security = "true" if item["has_security"] else "false"
            ev = "true" if item["has_ev_charging"] else "false"
            valet = "true" if item["has_valet"] else "false"
            avail = "true" if item["is_available"] else "false"
            rating = item["rating"] or 5.0
            rcount = item["review_count"] or 0
            img = f"'{item['image']}'" if item.get("image") else "NULL"
            sched = (item["schedule_json"] or "{}").replace("'", "''")
            owner = (item["owner_json"] or "{}").replace("'", "''")
            desc = (item["description"] or "").replace("'", "''")

            f.write(
                f"INSERT INTO public.listings (id, title, category, locality, address, lat, lng, "
                f"hourly_price, daily_price, monthly_price, vehicle_types, is_covered, has_cctv, "
                f"has_security, has_ev_charging, has_valet, is_available, rating, review_count, "
                f"image, schedule, owner, description) VALUES ("
                f"'{lid}', '{title}', '{category}', '{locality}', '{address}', {lat}, {lng}, "
                f"{h_price}, {d_price}, {m_price}, '{v_types}'::jsonb, {covered}, {cctv}, "
                f"{security}, {ev}, {valet}, {avail}, {rating}, {rcount}, "
                f"{img}, '{sched}'::jsonb, '{owner}'::jsonb, '{desc}') "
                f"ON CONFLICT (id) DO NOTHING;\n"
            )

        # 2. Bookings
        f.write("\n-- 2. PARKIT BOOKINGS\n")
        for b in backup_data.get("parkit_bookings", []):
            bid = b["id"].replace("'", "''")
            u_email = (b["user_email"] or "").replace("'", "''")
            u_name = (b["user_name"] or "").replace("'", "''")
            l_id = b["listing_id"].replace("'", "''")
            l_title = (b["listing_title"] or "").replace("'", "''")
            cat = (b["category"] or "").replace("'", "''")
            addr = (b["address"] or "").replace("'", "''")
            date = (b["date"] or "").replace("'", "''")
            stime = (b["start_time"] or "").replace("'", "''")
            etime = (b["end_time"] or "").replace("'", "''")
            dur = b["duration_hours"] or 1.0
            hrate = b["hourly_rate"] or 50.0
            ramt = b["rental_amount"] or 50.0
            pfee = b["platform_fee"] or 0.0
            tamt = b["total_amount"] or 50.0
            oearn = b["owner_earnings"] or 0.0
            stat = (b["status"] or "confirmed").replace("'", "''")
            vtype = (b["vehicle_type"] or "four_wheeler").replace("'", "''")
            vnum_val = b.get("vehicle_number")
            vnum = f"'{vnum_val.replace("'", "''")}'" if vnum_val else "NULL"
            oname_val = b.get("owner_name")
            oname = f"'{oname_val.replace("'", "''")}'" if oname_val else "NULL"
            ophone_val = b.get("owner_phone")
            ophone = f"'{ophone_val.replace("'", "''")}'" if ophone_val else "NULL"
            pin = (b["pin_code"] or "1234").replace("'", "''")
            qr = (b["qr_code"] or "").replace("'", "''")

            f.write(
                f"INSERT INTO public.bookings (id, user_email, user_name, listing_id, listing_title, "
                f"category, address, date, start_time, end_time, duration_hours, hourly_rate, "
                f"rental_amount, platform_fee, total_amount, owner_earnings, status, vehicle_type, "
                f"vehicle_number, owner_name, owner_phone, pin_code, qr_code) VALUES ("
                f"'{bid}', '{u_email}', '{u_name}', '{l_id}', '{l_title}', "
                f"'{cat}', '{addr}', '{date}', '{stime}', '{etime}', {dur}, {hrate}, "
                f"{ramt}, {pfee}, {tamt}, {oearn}, '{stat}', '{vtype}', "
                f"{vnum}, {oname}, {ophone}, '{pin}', '{qr}') "
                f"ON CONFLICT (id) DO NOTHING;\n"
            )

        # 3. Messages
        f.write("\n-- 3. PARKIT MESSAGES\n")
        for m in backup_data.get("parkit_messages", []):
            mid = m["id"].replace("'", "''")
            l_id = m["listing_id"].replace("'", "''")
            sender = (m["sender"] or "customer").replace("'", "''")
            sname = (m["sender_name"] or "User").replace("'", "''")
            txt = (m["text"] or "").replace("'", "''")
            ts = (m["timestamp"] or "").replace("'", "''")
            mdate = (m["date"] or "Today").replace("'", "''")

            f.write(
                f"INSERT INTO public.messages (id, listing_id, sender, sender_name, text, timestamp, message_date) VALUES ("
                f"'{mid}', '{l_id}', '{sender}', '{sname}', '{txt}', '{ts}', '{mdate}') "
                f"ON CONFLICT (id) DO NOTHING;\n"
            )

    print(f"Generated SQL seed file: {sql_file}")
    conn.close()

if __name__ == "__main__":
    export_data()

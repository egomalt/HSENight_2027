"""One-time, transactional import from a read-only legacy database into an empty PostgreSQL database."""
import os
from pathlib import Path
import sqlite3
import subprocess
import sys

tables = """users account_logins sessions email_tokens account_blocks account_admin_log
applications application_drafts application_reviews application_decisions participant_tickets
night_people event_registrations activity_bookings published_schedule""".split()
source = Path(sys.argv[1]).resolve()
db = sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)
db.execute('BEGIN')
def field(v):
    if v is None:
        return r'\N'
    if isinstance(v, bytes):
        return r'\\x' + v.hex()
    return str(v).replace('\\', '\\\\').replace('\t',r'\t').replace('\n',r'\n').replace('\r',r'\r')

with subprocess.Popen(['psql', '-X', '-v', 'ON_ERROR_STOP=1', '-d', os.environ['DATABASE_URL']],
                      stdin=subprocess.PIPE, text=True) as proc:
    def sql(line):
        print(line, file=proc.stdin)
    sql("BEGIN; LOCK TABLE users IN ACCESS EXCLUSIVE MODE;")
    sql("DO $$ BEGIN IF EXISTS(SELECT FROM users) OR EXISTS(SELECT FROM night_people) OR EXISTS(SELECT FROM published_schedule) OR EXISTS(SELECT FROM account_admin_log) THEN RAISE EXCEPTION 'Non-empty target'; END IF; END $$;")
    sql("ALTER TABLE event_registrations DISABLE TRIGGER registrations;")
    for table in tables:
        query = db.execute(f'SELECT * FROM {table}')
        cols = ','.join(col[0] for col in query.description)
        sql(f'COPY {table} ({cols}) FROM STDIN;')
        for row in query:
            sql('\t'.join(map(field,row)))
        sql(r'\.')
    for table in ['users','account_admin_log','night_people']:
        sql(f"SELECT setval('{table}_id_seq',coalesce(max(id),0)+1,false) FROM {table};")
    sql("ALTER TABLE event_registrations ENABLE TRIGGER registrations; COMMIT;")
    proc.stdin.close()
    sys.exit(proc.wait())

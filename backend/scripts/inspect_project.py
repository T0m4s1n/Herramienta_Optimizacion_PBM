import json
import sqlite3
from pathlib import Path

db = Path(__file__).resolve().parents[1] / "db.sqlite3"
c = sqlite3.connect(db)
pid = c.execute(
    "SELECT id FROM projects_project ORDER BY updated_at DESC LIMIT 1"
).fetchone()[0]
print("project_id", pid)
row = c.execute(
    "SELECT name, length(content), length(editor_document_pm) FROM projects_project WHERE id=?",
    (pid,),
).fetchone()
print("project", row)
sections = c.execute(
    "SELECT title, length(body), substr(body,1,80) FROM projects_projectsection WHERE project_id=? ORDER BY position",
    (pid,),
).fetchall()
print("sections:")
for s in sections:
    print(" ", s)
pm = c.execute(
    "SELECT editor_document_pm FROM projects_project WHERE id=?", (pid,)
).fetchone()[0]
if pm:
    obj = json.loads(pm)
    print("pm type", obj.get("type"), "content len", len(json.dumps(obj)))
    print("pm preview", json.dumps(obj)[:400])

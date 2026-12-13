import pathlib
import tempfile
import runpy
import shutil
import threading
import time
import json
import urllib.request
from unittest.mock import patch

root = pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    path = pathlib.Path(tmp)/"moonfox_server.py"
    shutil.copy(root/path.name,path)
    app = runpy.run_path(str(path))
    store = app["STORE"]
    m = app["MONITOR"]
    legacy = path.parent / "data" / "db.json"
    legacy.write_text(json.dumps({"sites":[{"id":"old","name":"legacy"}]}),encoding="utf-8-sig")
    migrated = app["Store"](path.parent/"migration.db")
    assert migrated.list_table("sites")[0]["id"]=="old"
    migrated.update_object("sites","old",{"name":"new"})
    with migrated.session() as db:
        migrated.set_meta(db,"migrated_from_json",False)
    assert app["Store"](migrated.path).list_table("sites")[0]["name"]=="new"
    store.upsert_object("sites",dict(id="site1",name="А",url="http://localhost",status="OK"))
    store.save_settings({"failureConfirmChecks":2,"telegramEnabled":False})
    with patch("urllib.request.urlopen") as mock:
        mock.return_value.__enter__.return_value.status=404
        m.check_all()
        assert store.list_table("sites")[0]["status"]=="OK"
        m.check_all()
        assert store.list_table("sites")[0]["status"]=="BAD"
        mock.return_value.__enter__.return_value.status=200
        m.check_all()
        assert store.list_table("sites")[0]["status"]=="OK"
        def change(*args,**kwargs):
            store.update_object("sites","site1",{"name":"Б"})
            return mock.return_value
        mock.side_effect=change
        m.check_all()
        assert store.list_table("sites")[0]["name"]=="Б"
    assert app["report"](store,24)[0]["checks"]==3
    assert app["details"](store,dict(kind="site",id="site1"))["incidents"][0]["ended"]
    with store.session() as db:
        for i in range(330):
            store.insert_event(db,"test","warn")
    app["backup"](store)
    assert len(list((path.parent/"data"/"backups").glob("*.db")))==1
    data=store.export_config()
    store.clear_history()
    store.import_config(data)
    assert app["report"](store,24)[0]["successes"]==1
    tick=app["bot_tick"]
    updates=[{"update_id":i,"message":{"date":time.time(),"chat":{"id":i},"text":"/help"}} for i in (1,2)]
    with patch.dict(tick.__globals__,telegram_api=lambda *a,**kw:updates):
        tick(m,{"telegramChat":"2","telegramCommandsEnabled":True})
        assert m.outbox.qsize()==1 and "/status" in m.outbox.get()
    with store.session() as db:
        assert store.get_meta(db,"botOffset")==3
    obj=dict(name="test",rule={"minutes":3,"confirm":2})
    hist=dict(ts="2026-01-01T10:00:00+00:00",observedStatus="BAD",ok=False)
    assert not app["decide"](obj,hist,"OK",{})
    hist["ts"]="2026-01-01T10:02:59+00:00"
    assert not app["decide"](obj,hist,"OK",{})
    hist["ts"]="2026-01-01T10:03:00+00:00"
    assert app["decide"](obj,hist,"OK",{})[1]=="bad"
    store.upsert_object("routers",dict(id="r1",name="R1",status="BAD"))
    store.upsert_object("routers",dict(id="r2",name="R2",status="OK"))
    assert app["save_rule"](store,dict(kind="router",id="r2",rule={"parent":"r1"}))["ok"]
    assert app["save_rule"](store,dict(kind="router",id="r1",rule={"parent":"r2"}))["error"]
    with patch.dict(m.check_router_logic.__globals__,ping_host=lambda *a:(False,0)):
        store.save_settings({"failureConfirmChecks":1,"telegramEnabled":True,"telegramToken":"fake"})
        m.check_all(False,True)
        assert not m.outbox.qsize()
        store.update_object("routers","r2",{"paused":True})
        assert app["details"](store,dict(kind="router",id="r2"))["incidents"][0]["ended"]
    server=app["ThreadingHTTPServer"](("127.0.0.1",0),app["Handler"])
    thread=threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    base="http://127.0.0.1:"+str(server.server_port)
    def api(route,**body):
        req=urllib.request.Request(base+"/api/"+route,json.dumps(body).encode(),{"Origin":base})
        with urllib.request.urlopen(req,timeout=4) as response:
            return json.load(response)
    try:
        assert api("state")["health"]["resources"]["rssMB"]>0
        assert api("rule",kind="site",id="site1",rule={"confirm":3})["ok"]
        assert len(api("events",hours=24,level="warn"))==301
        assert len(api("events",hours=24,level="warn",offset=300))==30
        assert api("details",kind="site",id="site1")["series"][0]["n"]>0
        print("PASS: HTTP, delayed failure, recovery, concurrent edit, backup, export, reports, events, health")
    finally:
        server.shutdown()
        server.server_close()

"""Exercises the built UI in isolated browsers. All requests are intercepted.
No site, live database, real account, or production secrets are used.
"""
from pathlib import Path
from base64 import urlsafe_b64encode
from datetime import datetime
from zoneinfo import ZoneInfo
from urllib.parse import urlparse
import json
import mimetypes
import os
import time
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).parent / ".verification-build"
SITE = "https://mesa-preview.test/mesa-a-dois/"
API = "https://mesa-fixture.invalid"
DAY = datetime.now(ZoneInfo("Europe/Lisbon")).date().isoformat()
USERS = {
    "a": {"id": "11111111-1111-4111-8111-111111111111", "aud": "authenticated", "role": "authenticated", "email": "a@example.invalid", "created_at": "2026-01-01T00:00:00Z", "app_metadata": {}, "user_metadata": {}},
    "b": {"id": "22222222-2222-4222-8222-222222222222", "aud": "authenticated", "role": "authenticated", "email": "b@example.invalid", "created_at": "2026-01-01T00:00:00Z", "app_metadata": {}, "user_metadata": {}},
}
NAMES = {"a": "Perfil A", "b": "Perfil B"}
states = {}
global_states = {}
writes = []
unexpected = []
errors = []
cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "cache-control": "no-store"}

def encoded(x):
    return urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip("=")

def token(seat):
    return encoded({"alg": "HS256", "typ": "JWT"}) + "." + encoded({"sub": USERS[seat]["id"], "exp": int(time.time()) + 3600, "role": "authenticated"}) + ".synthetic"

tokens = {s:token(s) for s in USERS}
feed = {"version":1,"references":[
    {"store":"continente","id":"Batata|g","cents":399,"pack":3000,"format":"pack","scope":"online","label":"Batata 3 kg (teste)","url":"https://www.continente.pt/","observedOn":DAY,"until":DAY},
    {"store":"intermarche","id":"Batata|g","cents":129,"pack":1000,"format":"kg","scope":"online","label":"Batata ao kg (teste)","url":"https://intermarche.pt/","observedOn":DAY,"until":DAY},
    {"store":"lidl","id":"Batata|g","cents":149,"pack":1500,"format":"pack","scope":"nacional","label":"Batata 1,5 kg (teste)","url":"https://www.lidl.pt/","observedOn":DAY,"until":DAY,"offer":{"from":DAY,"through":DAY,"terms":"Com Lidl Plus","condition":"card"}}
]}

def response(route, body, status=200):
    route.fulfill(status=status, headers=cors, content_type="application/json", body=json.dumps(body))

def mock(route):
    req = route.request
    url = urlparse(req.url)
    if req.method == "OPTIONS":
        if req.url.startswith(API + "/"):
            route.fulfill(status=204, headers=cors)
            return
        unexpected.append(req.url)
        route.abort()
        return
    if req.url.startswith(SITE) and req.method == "GET":
        relative = url.path.removeprefix("/mesa-a-dois/") or "index.html"
        if relative == "weekly-prices.json":
            response(route, feed)
            return
        path = (ROOT / relative).resolve()
        if path.is_file() and path.is_relative_to(ROOT.resolve()):
            route.fulfill(status=200, path=str(path), content_type=mimetypes.guess_type(str(path))[0] or "application/octet-stream")
            return
    if req.url.startswith(API + "/") and url.path == "/auth/v1/token":
        data = req.post_data_json
        seat = next((s for s,u in USERS.items() if u["email"] == data.get("email")),None)
        if not seat or data.get("password") != "fixture-password-only":
            response(route, {"code":"invalid_credentials","msg":"Invalid login credentials"},400)
            return
        response(route, {"access_token":tokens[seat],"token_type":"bearer","expires_in":3600,"refresh_token":"fixture-refresh-"+seat,"user":USERS[seat]})
        return
    if req.url.startswith(API + "/") and url.path == "/auth/v1/logout":
        response(route,{})
        return
    if req.url.startswith(API + "/") and url.path == "/auth/v1/user":
        seat = next((s for s,t in tokens.items() if req.headers.get("authorization")=="Bearer "+t),None)
        response(route,USERS[seat] if seat else {"error":"unauthorized"},200 if seat else 401)
        return
    if req.url.startswith(API + "/") and url.path == "/functions/v1/mesa-account":
        data = req.post_data_json
        operation = data["operation"]
        seat = next((s for s,t in tokens.items() if req.headers.get("authorization")=="Bearer "+t),None)
        if not seat:
            response(route,{"error":"unauthorized"},401)
            return
        period = states.setdefault(data["week_start"],{})
        if operation=="read":
            response(route,{"seat":seat,"names":NAMES,"entries":{**global_states,**period}})
            return
        payload=data.get("payload",{}); kind=payload.get("type")
        if operation!="write":
            unexpected.append(f"Unexpected operation {operation}")
            response(route,{"error":"unexpected"},400)
            return
        if kind=="meal":
            key=f'meal:{payload["day"]}:{payload["slot"]}'
            period[key] = None if payload.get("clear") else {k:payload[k] for k in ("recipe","title","servings")}
        elif kind=="shop":
            period["shop:"+payload["id"]] = {k:payload[k] for k in ("checked","cents")}
        elif kind=="extra":
            period["extra:"+payload["id"]] = None if payload.get("clear") else {k:payload[k] for k in ("name","qty")}
        elif kind=="budget":
            period["budget"]={k:payload[k] for k in ("courses","rest")}
        elif kind=="vote":
            global_states["vote:"+seat]=payload["vote"]
        elif kind=="taste":
            global_states["taste:"+seat]={k:payload[k] for k in ("likes","avoids")}
        else:
            unexpected.append(f"Unexpected payload {kind}")
            response(route,{"error":"unexpected"},400)
            return
        writes.append((seat,kind,payload))
        response(route,{"ok":True})
        return
    unexpected.append(req.url)
    route.abort()

def new_context(browser,width,height):
    context=browser.new_context(viewport={"width":width,"height":height}, service_workers="block")
    context.route("**/*",mock)
    page=context.new_page()
    page.on("pageerror",lambda e: errors.append(str(e)))
    return context,page

def login(page,seat):
    page.goto(SITE)
    expect(page.get_by_role("heading",name="À mesa, juntos.")).to_be_visible()
    page.get_by_label("E-mail").fill(USERS[seat]["email"])
    page.get_by_label("Palavra-passe",exact=True).fill("fixture-password-only")
    page.get_by_role("button",name="Entrar",exact=True).click()
    expect(page.get_by_role("heading",name="A nossa semana")).to_be_visible()
    expect(page.get_by_text("Em sincronia",exact=True)).to_be_visible()

def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),"Horizontal overflow"

def tabs(page,name):
    page.get_by_role("navigation",name="Secções").get_by_role("button",name=name).click()
    no_overflow(page)

with sync_playwright() as p:
    launch_args={"headless":True}
    if os.environ.get("MESA_TEST_CHROMIUM"):
        launch_args.update(executable_path=os.environ["MESA_TEST_CHROMIUM"],args=["--no-sandbox","--disable-dev-shm-usage"])
    browser=p.chromium.launch(**launch_args)
    a,one=new_context(browser,390,844)
    login(one,"a")
    no_overflow(one)
    one.locator(".meal-button").first.click()
    expect(one.get_by_role("dialog")).to_be_visible()
    one.get_by_role("dialog").locator("select").select_option("coxa")
    one.get_by_label("Doses",exact=True).fill("2")
    one.get_by_role("button",name="Guardar refeição").click()
    expect(one.get_by_role("dialog")).to_have_count(0)
    expect(one.locator(".meal-button").first).to_contain_text("Coxas de frango")
    print("PASS 390px: login, meal modal and saved meal")

    tabs(one,"Compras")
    expect(one.get_by_role("heading",name="Lista de compras")).to_be_visible()
    expect(one.locator(".basket-row")).to_have_count(2)
    expect(one.locator(".basket-row").filter(has_text="Batata")).to_contain_text("450")
    one.get_by_text("Comparar supermercados",exact=True).click()
    expect(one.locator(".compare-card")).to_contain_text("Último levantamento")
    expect(one.locator(".store-row").filter(has_text="Batata")).to_contain_text("3,99")
    expect(one.get_by_text("Menor total",exact=False)).to_have_count(0)
    one.locator(".store-tabs").get_by_role("button",name="Lidl").click()
    expect(one.locator(".store-row").filter(has_text="Batata")).to_contain_text("não incluído no total")
    one.locator(".store-tabs").get_by_role("button",name="Intermarché").click()
    expect(one.locator(".store-row").filter(has_text="Batata")).to_contain_text("0,58")
    one.locator(".store-row").filter(has_text="Batata").get_by_role("button",name="Usar na estimativa").click()
    expect(one.locator(".basket-row").filter(has_text="Batata")).to_contain_text("0,58")
    one.get_by_role("button",name="Preço: Batata",exact=True).click()
    one.get_by_label("Total pago (€)",exact=True).fill("1.2")
    one.get_by_role("button",name="Guardar total pago").click()
    expect(one.get_by_role("status")).to_contain_text("Preço guardado")
    one.get_by_role("checkbox",name="Comprado: Batata").check()
    expect(one.locator(".basket-summary")).to_contain_text("1,20")
    print("PASS 390px: shopping quantities, dated catalog, incomplete basket, conditional price, estimate and actual payment")

    one.get_by_label("Compras (€)",exact=True).fill("60")
    one.get_by_label("Restaurante (€)",exact=True).fill("15")
    one.get_by_role("button",name="Guardar orçamento").click()
    expect(one.locator(".basket-summary")).to_contain_text("60,00")
    tabs(one,"Preparar")
    expect(one.locator(".prep-grid")).to_contain_text("Coxas de frango")
    tabs(one,"Saídas")
    one.get_by_role("button",name="Todas as semanas").click()
    expect(one.locator(".agreement")).to_contain_text("Ainda não há acordo")
    tabs(one,"Gostos")
    one.get_by_label("Prefiro",exact=True).fill("frango")
    one.get_by_label("Quero evitar",exact=True).fill("atum")
    one.get_by_role("button",name="Guardar os meus gostos").click()
    expect(one.get_by_text("Gostos guardados.",exact=True)).to_be_visible()
    print("PASS 390px: independent budgets, preparation, vote and tastes")

    b,two=new_context(browser,360,800)
    login(two,"b")
    expect(two.locator(".meal-button").first).to_contain_text("Coxas de frango")
    tabs(two,"Saídas")
    expect(two.locator(".voter").first).to_contain_text("Todas as semanas")
    two.get_by_role("button",name="Todas as semanas").click()
    expect(two.locator(".agreement")).to_contain_text("Combinado: Todas as semanas")
    # Refetch on reload in the other independent browser session.
    one.reload()
    expect(one.get_by_role("heading",name="A nossa semana")).to_be_visible()
    tabs(one,"Saídas")
    expect(one.locator(".agreement")).to_contain_text("Combinado: Todas as semanas")
    assert global_states["vote:a"]==1 and global_states["vote:b"]==1
    assert global_states["taste:a"]["likes"]=="frango"
    print("PASS 360px: second account sees persisted meal and independent agreement; first reload reads shared mock state")

    two.get_by_role("button",name="Sair deste dispositivo").click()
    expect(two.get_by_role("heading",name="À mesa, juntos.")).to_be_visible()
    expect(two.get_by_role("navigation",name="Secções")).to_have_count(0)
    print("PASS logout clears the private UI")
    one.set_viewport_size({"width":1280,"height":800})
    tabs(one,"Semana")
    no_overflow(one)
    print("PASS 1280px: desktop layout smoke")
    assert not errors, errors
    assert not unexpected, unexpected
    assert len(writes)==8, writes
    a.close(); b.close(); browser.close()
    print("PASS no unexpected requests or page errors; all writes stayed in mock")

import base64, hashlib, hmac, json


def _b(x):
    return base64.urlsafe_b64encode(x).rstrip(b"=").decode()


def forge(table_id, secret="wrong-secret"):
    h = _b(json.dumps({"alg": "HS256"}).encode())
    p = _b(json.dumps({"sid": "x", "tableId": table_id, "tableNumber": "T09"}).encode())
    s = _b(hmac.new(secret.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest())
    return f"{h}.{p}.{s}"

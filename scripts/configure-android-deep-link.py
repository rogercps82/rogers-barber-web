#!/usr/bin/env python3
"""Register and verify Android recovery deep links after Capacitor sync."""
from pathlib import Path
import xml.etree.ElementTree as ET

MANIFEST = Path("android/app/src/main/AndroidManifest.xml")
ANDROID = "{http://schemas.android.com/apk/res/android}"
SCHEME = "com.rogersbarber.app"
HOST = "auth"
PATH = "/recovery"

if not MANIFEST.exists():
    raise SystemExit(f"Android manifest not found: {MANIFEST}")

ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
tree = ET.parse(MANIFEST)
root = tree.getroot()

activity = next(
    (item for item in root.iter("activity")
     if item.get(ANDROID + "name", "").endswith("MainActivity")),
    None,
)
if activity is None:
    raise SystemExit("Capacitor MainActivity was not found")

changed = False
if activity.get(ANDROID + "launchMode") != "singleTask":
    activity.set(ANDROID + "launchMode", "singleTask")
    changed = True
if activity.get(ANDROID + "exported") != "true":
    activity.set(ANDROID + "exported", "true")
    changed = True

# Use a scheme-only filter. Android then routes the custom URI to the app even
# if the callback path receives a trailing slash or query variation. App.tsx
# still validates the exact host/path before accepting a recovery credential.
def is_scheme_filter(intent_filter):
    actions = {n.get(ANDROID + "name") for n in intent_filter.findall("action")}
    categories = {n.get(ANDROID + "name") for n in intent_filter.findall("category")}
    data = intent_filter.findall("data")
    return (
        "android.intent.action.VIEW" in actions
        and "android.intent.category.DEFAULT" in categories
        and "android.intent.category.BROWSABLE" in categories
        and any(n.get(ANDROID + "scheme") == SCHEME for n in data)
    )

if not any(is_scheme_filter(f) for f in activity.findall("intent-filter")):
    f = ET.SubElement(activity, "intent-filter")
    ET.SubElement(f, "action", {ANDROID + "name": "android.intent.action.VIEW"})
    ET.SubElement(f, "category", {ANDROID + "name": "android.intent.category.DEFAULT"})
    ET.SubElement(f, "category", {ANDROID + "name": "android.intent.category.BROWSABLE"})
    ET.SubElement(f, "data", {ANDROID + "scheme": SCHEME})
    changed = True

if changed:
    tree.write(MANIFEST, encoding="utf-8", xml_declaration=True)

# Verify the post-sync manifest, not the pre-sync generated manifest.
verified = ET.parse(MANIFEST).getroot()
verified_activity = next(
    (item for item in verified.iter("activity")
     if item.get(ANDROID + "name", "").endswith("MainActivity")),
    None,
)
if verified_activity is None:
    raise SystemExit("Deep-link verification failed: MainActivity missing")
if verified_activity.get(ANDROID + "launchMode") != "singleTask":
    raise SystemExit("Deep-link verification failed: launchMode is not singleTask")
if verified_activity.get(ANDROID + "exported") != "true":
    raise SystemExit("Deep-link verification failed: MainActivity is not exported")
if not any(is_scheme_filter(f) for f in verified_activity.findall("intent-filter")):
    raise SystemExit("Deep-link verification failed: custom scheme filter missing")

print(f"Verified Android custom scheme: {SCHEME}")
print(f"Expected recovery callback: {SCHEME}://{HOST}{PATH}")
print("Verified MainActivity: exported=true, launchMode=singleTask")

#!/usr/bin/env python3
"""Add the Roger's Barber recovery URI intent filter to the generated Capacitor app."""
from pathlib import Path
import xml.etree.ElementTree as ET

manifest = Path("android/app/src/main/AndroidManifest.xml")
if not manifest.exists():
    raise SystemExit(f"Android manifest not found: {manifest}")

android = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
tree = ET.parse(manifest)
root = tree.getroot()

activity = None
for candidate in root.iter("activity"):
    name = candidate.get(android + "name", "")
    if name.endswith("MainActivity"):
        activity = candidate
        break

if activity is None:
    raise SystemExit("Capacitor MainActivity was not found in AndroidManifest.xml")

for intent_filter in activity.findall("intent-filter"):
    data = intent_filter.find("data")
    if data is not None and data.get(android + "scheme") == "com.rogersbarber.app":
        print("Recovery deep link already configured.")
        break
else:
    intent_filter = ET.SubElement(activity, "intent-filter")
    ET.SubElement(intent_filter, "action", {android + "name": "android.intent.action.VIEW"})
    ET.SubElement(intent_filter, "category", {android + "name": "android.intent.category.DEFAULT"})
    ET.SubElement(intent_filter, "category", {android + "name": "android.intent.category.BROWSABLE"})
    ET.SubElement(intent_filter, "data", {
        android + "scheme": "com.rogersbarber.app",
        android + "host": "auth",
        android + "path": "/recovery",
    })
    tree.write(manifest, encoding="utf-8", xml_declaration=True)
    print("Recovery deep link registered: com.rogersbarber.app://auth/recovery")

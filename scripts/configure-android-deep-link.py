#!/usr/bin/env python3
"""Register and verify the Roger's Barber recovery deep link in Capacitor Android."""
from pathlib import Path
import xml.etree.ElementTree as ET

manifest = Path("android/app/src/main/AndroidManifest.xml")
if not manifest.exists():
    raise SystemExit(f"Android manifest not found: {manifest}")

android = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
tree = ET.parse(manifest)
root = tree.getroot()

activity = next(
    (
        candidate
        for candidate in root.iter("activity")
        if candidate.get(android + "name", "").endswith("MainActivity")
    ),
    None,
)
if activity is None:
    raise SystemExit("Capacitor MainActivity was not found in AndroidManifest.xml")

changed = False
# Capacitor must deliver a new VIEW intent to the existing MainActivity instance.
if activity.get(android + "launchMode") != "singleTask":
    activity.set(android + "launchMode", "singleTask")
    changed = True

expected_scheme = "com.rogersbarber.app"
expected_host = "auth"
expected_path = "/recovery"

def has_recovery_filter():
    for intent_filter in activity.findall("intent-filter"):
        actions = {
            node.get(android + "name")
            for node in intent_filter.findall("action")
        }
        categories = {
            node.get(android + "name")
            for node in intent_filter.findall("category")
        }
        data_nodes = intent_filter.findall("data")
        if (
            "android.intent.action.VIEW" in actions
            and "android.intent.category.DEFAULT" in categories
            and "android.intent.category.BROWSABLE" in categories
            and any(
                node.get(android + "scheme") == expected_scheme
                and node.get(android + "host") == expected_host
                and node.get(android + "path") == expected_path
                for node in data_nodes
            )
        ):
            return True
    return False

if not has_recovery_filter():
    intent_filter = ET.SubElement(activity, "intent-filter")
    ET.SubElement(intent_filter, "action", {
        android + "name": "android.intent.action.VIEW"
    })
    ET.SubElement(intent_filter, "category", {
        android + "name": "android.intent.category.DEFAULT"
    })
    ET.SubElement(intent_filter, "category", {
        android + "name": "android.intent.category.BROWSABLE"
    })
    ET.SubElement(intent_filter, "data", {
        android + "scheme": expected_scheme,
        android + "host": expected_host,
        android + "path": expected_path,
    })
    changed = True

if changed:
    tree.write(manifest, encoding="utf-8", xml_declaration=True)

# Re-read the generated manifest so the build fails if Android cannot match the URI.
verified = ET.parse(manifest).getroot()
verified_activity = next(
    (
        candidate
        for candidate in verified.iter("activity")
        if candidate.get(android + "name", "").endswith("MainActivity")
    ),
    None,
)
if verified_activity is None or verified_activity.get(android + "launchMode") != "singleTask":
    raise SystemExit("Deep-link verification failed: MainActivity launchMode must be singleTask")

verified_filter = False
for intent_filter in verified_activity.findall("intent-filter"):
    actions = {node.get(android + "name") for node in intent_filter.findall("action")}
    categories = {node.get(android + "name") for node in intent_filter.findall("category")}
    for node in intent_filter.findall("data"):
        if (
            node.get(android + "scheme") == expected_scheme
            and node.get(android + "host") == expected_host
            and node.get(android + "path") == expected_path
            and "android.intent.action.VIEW" in actions
            and "android.intent.category.DEFAULT" in categories
            and "android.intent.category.BROWSABLE" in categories
        ):
            verified_filter = True

if not verified_filter:
    raise SystemExit("Deep-link verification failed: recovery VIEW intent filter is incomplete")

print("Verified Android recovery deep link: com.rogersbarber.app://auth/recovery")
print("Verified MainActivity launchMode: singleTask")

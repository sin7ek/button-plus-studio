import sys
import types
from pathlib import Path
import unittest
from types import SimpleNamespace
root=Path(__file__).parents[1]
package="studio_discovery_test"
pkg=types.ModuleType(package)
pkg.__path__=[str(root/"custom_components/button_plus_studio")]
sys.modules[package]=pkg
from studio_discovery_test.discovery import address_from_url, discover_devices

class DiscoveryTests(unittest.TestCase):
    def test_only_local_addresses(self):
        self.assertEqual(address_from_url("http://192.168.1.50/config"),"192.168.1.50")
        for url in ("http://example.org","http://127.0.0.1","homeassistant://device","http://user:pw@192.168.1.50","http://169.254.169.254"):
            self.assertIsNone(address_from_url(url))
    def test_merge_and_registry_filter(self):
        devices=[SimpleNamespace(identifiers={("mqtt","btn_demo")},name="Panel",configuration_url="http://192.168.1.50"),
                 SimpleNamespace(identifiers={("mqtt","fridge")},name="Fridge",configuration_url="http://192.168.1.5")]
        found=discover_devices({"btn_demo","another"}, {"saved":"192.168.1.90"}, devices)
        by_id={x["id"]:x for x in found}
        self.assertEqual(set(by_id),{"btn_demo","another","saved"})
        self.assertEqual(by_id["btn_demo"]["address"],"192.168.1.50")
        self.assertEqual(by_id["btn_demo"]["name"],"Panel")
        self.assertIsNone(by_id["another"]["address"])

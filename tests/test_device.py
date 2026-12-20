import importlib.util
import json
from pathlib import Path
import sys
import types
import unittest

root=Path(__file__).parents[1]
package="studio_test"
pkg=types.ModuleType(package)
pkg.__path__=[str(root/"custom_components/button_plus_studio")]
sys.modules[package]=pkg
from studio_test.device import config_url, decode_config, MAX_CONFIG_BYTES

class DeviceTests(unittest.TestCase):
    def test_local_ip_only(self):
        self.assertEqual(config_url("192.168.1.50"),"http://192.168.1.50/config")
        self.assertEqual(config_url("172.16.0.4"),"http://172.16.0.4/config")
        for host in ("http://192.168.1.50","192.168.1.50:8123","example.com","169.254.169.254","127.0.0.1","8.8.8.8","::1","192.168.1.50/configsave","user@192.168.1.50"):
            with self.subTest(host=host), self.assertRaises(ValueError):
                config_url(host)
    def test_config_accepted(self):
        raw=(root/"examples/demo-config.json").read_bytes()
        self.assertEqual(decode_config(raw),json.loads(raw))
    def test_invalid_responses(self):
        for body in (b"<html>", b"[]", b"{}", b" "*(MAX_CONFIG_BYTES+1), b'{"core":{},"info":{},"buttons":[],"displayitems":[],"brokers":[]}'):
            with self.assertRaises(ValueError):
                decode_config(body)

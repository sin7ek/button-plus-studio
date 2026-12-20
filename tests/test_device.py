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

from copy import deepcopy
from unittest.mock import AsyncMock, MagicMock, patch
from studio_test.device import layout_sections, prepare_layout_write, apply_layout

class WriteTests(unittest.TestCase):
    def setUp(self):
        self.current=json.loads((root/"examples/demo-config.json").read_text())
        self.base=deepcopy(layout_sections(self.current))
        self.draft=deepcopy(self.base)
        self.draft["buttons"][0]["toplabel"]="New label"
    def test_only_changed_section(self):
        delta=prepare_layout_write(self.current,"btn_demo",self.base,self.draft)
        self.assertEqual(delta,{"buttons":self.draft["buttons"]})
        self.assertNotIn("brokers",delta)
    def test_stale_and_wrong_panel(self):
        with self.assertRaises(ValueError):
            prepare_layout_write(self.current,"btn_wrong",self.base,self.draft)
        self.current["buttons"][0]["label"]="external change"
        with self.assertRaises(ValueError):
            prepare_layout_write(self.current,"btn_demo",self.base,self.draft)
    def test_protected_fields_rejected(self):
        self.draft["brokers"]=[]
        with self.assertRaises(ValueError):
            prepare_layout_write(self.current,"btn_demo",self.base,self.draft)
    def test_main_color_only_preserves_core(self):
        base={**self.base,"core_color":self.current["core"]["color"]}
        draft={**deepcopy(base),"core_color":0x123456}
        delta=prepare_layout_write(self.current,"btn_demo",base,draft)
        self.assertEqual(delta,{"core":{**self.current["core"],"color":0x123456}})
        draft["core"]={"deviceid":"evil"}
        with self.assertRaises(ValueError):
            prepare_layout_write(self.current,"btn_demo",base,draft)
        del draft["core"]
        self.current["core"]["color"]=0
        with self.assertRaises(ValueError):
            prepare_layout_write(self.current,"btn_demo",base,draft)
    def test_bad_ids_rejected(self):
        self.draft["buttons"].append(deepcopy(self.draft["buttons"][0]))
        with self.assertRaises(ValueError):
            prepare_layout_write(self.current,"btn_demo",self.base,self.draft)
    def test_no_changes(self):
        self.assertEqual(prepare_layout_write(self.current,"btn_demo",self.base,self.base),{})

class TransportTests(unittest.IsolatedAsyncioTestCase):
    async def test_post_once_then_readback(self):
        import aiohttp
        current=json.loads((root/"examples/demo-config.json").read_text())
        base=deepcopy(layout_sections(current))
        draft=deepcopy(base)
        draft["buttons"][0]["toplabel"]="Changed"
        latest=deepcopy(current)
        latest["buttons"]=draft["buttons"]
        session=MagicMock()
        response=MagicMock(status=200)
        session.post.return_value.__aenter__=AsyncMock(return_value=response)
        session.post.return_value.__aexit__=AsyncMock(return_value=False)
        with patch("studio_test.device.read_config",new=AsyncMock(side_effect=[current,latest])), patch("asyncio.sleep",new=AsyncMock()):
            result=await apply_layout(session,"192.168.1.50","btn_demo",base,draft)
        self.assertTrue(result["verified"])
        session.post.assert_called_once()
        self.assertEqual(session.post.call_args.args[0],"http://192.168.1.50/configsave")
        self.assertEqual(json.loads(session.post.call_args.kwargs["data"]),{"buttons":draft["buttons"]})
        self.assertFalse(session.post.call_args.kwargs["allow_redirects"])
    async def test_main_color_post_and_verify(self):
        current=json.loads((root/"examples/demo-config.json").read_text())
        base={**deepcopy(layout_sections(current)),"core_color":current["core"]["color"]}
        draft={**deepcopy(base),"core_color":0x123456}
        latest=deepcopy(current)
        latest["core"]["color"]=draft["core_color"]
        session=MagicMock()
        response=MagicMock(status=200)
        session.post.return_value.__aenter__=AsyncMock(return_value=response)
        session.post.return_value.__aexit__=AsyncMock(return_value=False)
        with patch("studio_test.device.read_config",new=AsyncMock(side_effect=[current,latest])), patch("asyncio.sleep",new=AsyncMock()):
            result=await apply_layout(session,"192.168.1.50","btn_demo",base,draft)
        self.assertTrue(result["verified"])
        self.assertEqual(json.loads(session.post.call_args.kwargs["data"]),{"core":latest["core"]})
    async def test_post_timeout_not_retried(self):
        current=json.loads((root/"examples/demo-config.json").read_text())
        base=deepcopy(layout_sections(current));draft=deepcopy(base)
        draft["buttons"][0]["label"]="Changed"
        session=MagicMock()
        session.post.side_effect=TimeoutError()
        with patch("studio_test.device.read_config",new=AsyncMock(return_value=current)), patch("asyncio.sleep",new=AsyncMock()):
            result=await apply_layout(session,"192.168.1.50","btn_demo",base,draft)
        self.assertFalse(result["verified"])
        session.post.assert_called_once()
    async def test_conflict_never_posts(self):
        current=json.loads((root/"examples/demo-config.json").read_text())
        base=deepcopy(layout_sections(current));draft=deepcopy(base)
        current["buttons"][0]["toplabel"]="External"
        session=MagicMock()
        with patch("studio_test.device.read_config",new=AsyncMock(return_value=current)):
            with self.assertRaises(ValueError):
                await apply_layout(session,"192.168.1.50","btn_demo",base,draft)
        session.post.assert_not_called()

class DiagnosticsTests(unittest.TestCase):
    def test_difference_report(self):
        from studio_test.device import layout_diagnostics
        before=json.loads((root/"examples/demo-config.json").read_text())
        expected=deepcopy(layout_sections(before))
        actual=deepcopy(before)
        expected["displayitems"][0]["x"]=20
        actual["displayitems"][0]["x"]=10
        expected["buttons"][0]["topics"]=[{"payload":"SECRET"}]
        result=layout_diagnostics(expected,actual,before)
        self.assertTrue(result["available"])
        self.assertNotIn("SECRET",json.dumps(result))
        self.assertTrue(any(x.get("expected")==20 and x.get("actual")==10 for x in result["differences"]))
        self.assertTrue(any(x["field"]=="topics" for x in result["differences"]))
    def test_missing_and_no_readback(self):
        from studio_test.device import layout_diagnostics
        before=json.loads((root/"examples/demo-config.json").read_text())
        actual=deepcopy(before)
        actual["buttons"]=[]
        result=layout_diagnostics(layout_sections(before),actual,before)
        self.assertTrue(any(x["field"]=="missing item" for x in result["differences"]))
        self.assertFalse(layout_diagnostics(layout_sections(before),None)["available"])

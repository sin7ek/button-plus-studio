import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("model",Path(__file__).parents[1]/"custom_components/button_plus_studio/model.py")
model=importlib.util.module_from_spec(spec)
spec.loader.exec_module(model)

class ProtocolTests(unittest.TestCase):
    def test_confirmed_events(self):
        for event in ("shortpress","release","click"):
            self.assertEqual(model.parse_event("buttonplus/btn_demo/button/3-1/pushbutton",'{"event_type":"'+event+'"}'),("btn_demo","3-1",event))
    def test_no_display_or_bad_payload(self):
        for topic,payload in [("buttonplus/btn_demo/displayitem/2/value/state","2975"),("buttonplus/id/button/3-1/pushbutton","bad"),("buttonplus/id/button/3-1/pushbutton","[]"),("buttonplus/id/button/3-1/pushbutton",'{"event_type":"oops"}')]:
            self.assertIsNone(model.parse_event(topic,payload))
    def test_display_feedback(self):
        self.assertEqual(model.parse_display_state("buttonplus/btn_demo/displayitem/2/value/state","2975"),("btn_demo","2","2975"))
        self.assertIsNone(model.parse_display_state("buttonplus/btn_demo/button/3-1/pushbutton","2975"))
        self.assertIsNone(model.parse_display_state("buttonplus/btn_demo/displayitem/2/value/set","2975"))
    def test_profile_disabled_default(self):
        profile=model.validate_profile({"device_id":"test","password":"secret","bindings":[{"button":"3-1","event":"shortpress","entity":"light.living","service":"light.toggle"}]})
        self.assertNotIn("password",profile)
        self.assertIsNone(model.matching_action(profile,"3-1","shortpress"))
        profile["enabled"]=True
        self.assertEqual(model.matching_action(profile,"3-1","shortpress")["entity"],"light.living")
        self.assertIsNone(model.matching_action(profile,"3-1","release"))
    def test_action_status(self):
        profile=model.validate_profile({"device_id":"test","bindings":[{"button":"7-1","event":"shortpress","entity":"light.living","service":"light.toggle"}]})
        self.assertEqual(model.action_status(None,"7-1","shortpress"),"No saved profile")
        self.assertEqual(model.action_status(profile,"7-1","shortpress"),"Runtime disabled")
        profile["enabled"]=True
        self.assertEqual(model.action_status(profile,"7-1","release"),"No matching binding")
        self.assertEqual(model.action_status(profile,"7-1","shortpress",True),"Retained event ignored")
        self.assertEqual(model.action_status(profile,"7-1","shortpress"),"Queued")
    def test_invalid_action(self):
        with self.assertRaises(ValueError):
            model.validate_profile({"device_id":"test","bindings":[{"button":"3-1","event":"click","entity":"light.living","service":"homeassistant.restart"}]})
    def test_wrong_domain(self):
        with self.assertRaises(ValueError):
            model.validate_profile({"device_id":"test","bindings":[{"button":"3-1","event":"click","entity":"switch.living","service":"light.toggle"}]})
    def test_no_wildcards(self):
        for value in ("+", "#", "foo/bar"):
            with self.assertRaises(ValueError):model.device_id(value)
    def test_duplicates(self):
        b={"button":"3-1","event":"click","entity":"light.living","service":"light.toggle"}
        with self.assertRaises(ValueError):
            model.validate_profile({"device_id":"test","bindings":[b,b]})
    def test_custom_topic(self):
        self.assertEqual(model.display_topic("btn_test","2"),"buttonplus/studio/btn_test/display/2")
        self.assertEqual(model.display_payload("unavailable"),"—")
        self.assertEqual(model.display_payload("1704"),"1704")

if __name__=="__main__":unittest.main()

class LEDTests(unittest.TestCase):
    def test_led_profile_and_legacy_migration(self):
        old=model.validate_profile({"device_id":"test"})
        self.assertEqual(old["leds"],[])
        raw={"device_id":"test","enabled":True,"leds":[{"button":"3-1","side":"front","entity":"light.living","active":"on","on":"#00ff00","off":"#000000"}]}
        rule=model.validate_profile(raw)["leds"][0]
        self.assertEqual(model.led_topic("test","3-1","front"),"buttonplus/studio/test/led/3-1/front")
        self.assertEqual(model.led_payload(rule,"on"),"#00FF00")
        self.assertEqual(model.led_payload(rule,"off"),"#000000")
        self.assertEqual(model.led_payload(rule,"unavailable"),"#000000")
        with self.assertRaises(ValueError):
            model.validate_profile({**raw,"leds":raw["leds"]*2})
        with self.assertRaises(ValueError):
            model.validate_profile({**raw,"leds":[{**raw["leds"][0],"on":"red"}]})

    def test_native_rgb_commands(self):
        for side in ("front","wall"):
            raw={"device_id":"test","leds":[{"button":"7-1","side":side,"entity":"light.living","active":"on","on":"#00ff00","off":"#000000","transport":"native","brightness":12}]}
            b=model.validate_profile(raw)["leds"][0]
            prefix=f"buttonplus/test/button/7-1/led/{side}"
            self.assertEqual(model.led_messages("test",b,model.led_payload(b,"on")),[(prefix+"/on/set","on"),(prefix+"/brightness/set","12"),(prefix+"/rgb/set","#00FF00")])
            for bad in (-1,101,True,12.5,"20"):
                with self.assertRaises(ValueError):
                    model.validate_profile({"device_id":"test","leds":[{**raw["leds"][0],"brightness":bad}]})
        old=model.validate_profile({"device_id":"test","leds":[{k:v for k,v in raw["leds"][0].items() if k not in ("transport","brightness")}]})["leds"][0]
        self.assertEqual(old["transport"],"custom")
        self.assertEqual(model.led_messages("test",old,"#00FF00"),[("buttonplus/studio/test/led/7-1/wall","#00FF00")])

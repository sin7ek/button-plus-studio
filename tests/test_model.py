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

class ConditionalTests(unittest.TestCase):
    def state(self,value,**attrs):
        from types import SimpleNamespace
        return SimpleNamespace(state=value,attributes=attrs)
    def test_priority_and_independent_brightness(self):
        raw={"device_id":"test","leds":[{"button":"7-1","side":"wall","entity":"media_player.wiim","active":"playing","on":"#00ff00","off":"#000000","transport":"native","brightness":20,"other_brightness":7,"conditions":[{"entity":"media_player.other","attribute":"app_name","value":"Music Assistant","operator":"contains","color":"#18bdf5","brightness":12},{"attribute":"source","value":"Spotify","operator":"contains","color":"#1ed760","brightness":30}]}]}
        b=model.validate_profile(raw)["leds"][0]
        self.assertEqual(model.led_appearance(b,self.state("playing",source="SPOTIFY connect")),("#1ED760",30))
        self.assertEqual(model.led_appearance(b,self.state("playing",source="Spotify"),lambda _:self.state("playing",app_name="Music Assistant")),("#18BDF5",12))
        self.assertEqual(model.led_appearance(b,self.state("paused")),("#000000",7))
        self.assertEqual(model.tracked_entities(b),{"media_player.wiim","media_player.other"})
    def test_attribute_percent_and_native_labels(self):
        raw={"device_id":"test","labels":[{"button":"3-1","field":"label","entity":"media_player.wiim","attribute":"volume_level","format":"percent"}]}
        b=model.validate_profile(raw)["labels"][0]
        self.assertEqual(model.label_payload(b,self.state("playing",volume_level=.37)),"37")
        self.assertEqual(model.label_topic("test",b),"buttonplus/test/button/3-1/label/set")
        self.assertEqual(model.label_payload(b,self.state("unavailable",volume_level=.37)),"—")
        self.assertEqual(model.label_payload(b,self.state("playing",volume_level=float("inf"))),"—")
    def test_icon_allowlist(self):
        raw={"device_id":"test","labels":[{"button":"3-1","field":"svg","entity":"media_player.wiim","value":"playing","active_icon":"play","other_icon":"pause"}]}
        b=model.validate_profile(raw)["labels"][0]
        self.assertIn("<svg",model.label_payload(b,self.state("playing")))
        self.assertIn("<rect",model.label_payload(b,self.state("paused")))
        self.assertEqual(model.label_topic("test",b),"buttonplus/test/button/3-1/svg/set")
        raw["labels"][0]["active_icon"]="<script>"
        with self.assertRaises(ValueError):model.validate_profile(raw)
    def test_bounded_volume_and_repeat(self):
        raw={"device_id":"test","bindings":[{"button":"6-1","entity":"media_player.wiim","event":"longpress","service":"media_player.volume_step_up","step":3,"maximum":60,"interval":300}]}
        b=model.validate_profile(raw)["bindings"][0]
        self.assertEqual(model.resolve_action(b,self.state("playing",volume_level=.59)),("media_player","volume_set",{"entity_id":"media_player.wiim","volume_level":.6}))
        self.assertEqual(model.resolve_action(b,self.state("playing",volume_level=.7))[2]["volume_level"],.7)
        self.assertFalse(model.repeat_allowed(b,"longpress",10,10.2,True))
        self.assertTrue(model.repeat_allowed(b,"longpress",10,10.31,True))
        self.assertFalse(model.repeat_allowed({"service":"light.toggle"},"longpress",10,11,True))
        with self.assertRaises(ValueError):model.resolve_action(b,self.state("playing"))
    def test_dim_and_mute(self):
        b={"service":"light.dim_down","entity":"light.room","step":10,"maximum":60}
        self.assertEqual(model.resolve_action(b,self.state("on",brightness=10))[1],"turn_off")
        b={"service":"media_player.volume_mute","entity":"media_player.wiim"}
        self.assertEqual(model.resolve_action(b,self.state("playing",is_volume_muted=False))[2]["is_volume_muted"],True)

class MediaChoiceTests(unittest.TestCase):
    def state(self,**attrs):
        from types import SimpleNamespace
        return SimpleNamespace(state="playing",attributes=attrs)
    def binding(self,service,**kw):
        raw={"device_id":"test","bindings":[{"button":"3-1","event":"shortpress","entity":"media_player.wiim","service":service,**kw}]}
        return model.validate_profile(raw)["bindings"][0]
    def test_select_source_and_live_validation(self):
        action=self.binding("media_player.select_source",choice="TV")
        self.assertEqual(model.resolve_action(action,self.state(source="USB",source_list=["USB","TV"])),("media_player","select_source",{"entity_id":"media_player.wiim","source":"TV"}))
        with self.assertRaises(ValueError):model.resolve_action(action,self.state(source="USB",source_list=["USB"]))
        with self.assertRaises(ValueError):self.binding("media_player.select_source")
    def test_cycle_filtered_and_wrap(self):
        action=self.binding("media_player.source_next",choices=["TV","Optical In","Spotify"])
        self.assertEqual(model.resolve_action(action,self.state(source="Optical In",source_list=["USB","TV","Optical In","DLNA"]))[2]["source"],"TV")
        self.assertEqual(model.resolve_action(action,self.state(source="USB",source_list=["USB","TV","Optical In","DLNA"]))[2]["source"],"TV")
        with self.assertRaises(ValueError):model.resolve_action(action,self.state(source="USB",source_list=["USB"]))
        action=self.binding("media_player.source_previous")
        self.assertEqual(model.resolve_action(action,self.state(source="USB",source_list=["USB","DLNA"]))[2]["source"],"DLNA")
    def test_sound_mode_and_shuffle_repeat(self):
        action=self.binding("media_player.sound_mode_next")
        self.assertEqual(model.resolve_action(action,self.state(sound_mode="Off",sound_mode_list=["Off","Flat"]))[2]["sound_mode"],"Flat")
        action=self.binding("media_player.select_sound_mode",choice="Off")
        self.assertEqual(model.resolve_action(action,self.state(sound_mode_list=["Off","Flat"]))[2]["sound_mode"],"Off")
        action=self.binding("media_player.shuffle_toggle")
        self.assertTrue(model.resolve_action(action,self.state(shuffle=False))[2]["shuffle"])
        action=self.binding("media_player.shuffle_set",choice="off")
        self.assertFalse(model.resolve_action(action,self.state())[2]["shuffle"])
        action=self.binding("media_player.repeat_cycle")
        self.assertEqual(model.resolve_action(action,self.state(repeat="one"))[2]["repeat"],"off")
        with self.assertRaises(ValueError):self.binding("media_player.repeat_set",choice="invalid")

class MediaProfileTests(unittest.TestCase):
    def test_detector_defaults_and_validation(self):
        self.assertEqual(model.validate_profile({"device_id":"test"})["media_detector"],{"primary":"","fallback":""})
        values={"primary":"media_player.ma","fallback":"media_player.native"}
        self.assertEqual(model.validate_profile({"device_id":"test","media_detector":values})["media_detector"],values)
        for invalid in ({"primary":"light.test"},{"primary":"media_player.same","fallback":"media_player.same"}):
            with self.assertRaises(ValueError):
                model.validate_profile({"device_id":"test","media_detector":invalid})
    def test_auto_source_opt_in(self):
        led={"button":"3-1","side":"front","entity":"media_player.native","active":"playing","on":"#FFFFFF","off":"#000000"}
        self.assertFalse(model.validate_profile({"device_id":"test","leds":[led]})["leds"][0]["auto_source"])
        led["auto_source"]=True
        self.assertTrue(model.validate_profile({"device_id":"test","leds":[led]})["leds"][0]["auto_source"])

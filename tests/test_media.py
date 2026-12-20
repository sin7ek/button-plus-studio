import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest

spec=importlib.util.spec_from_file_location("media",Path(__file__).parents[1]/"custom_components/button_plus_studio/media.py")
media=importlib.util.module_from_spec(spec)
spec.loader.exec_module(media)

def state(status="playing", **attributes):
    return SimpleNamespace(state=status, attributes=attributes)

ENTITY="media_player.ma_demo"
def ma():
    return state(app_id="music_assistant",source="Music Assistant Queue",media_content_id="library://track/1",media_title="Demo",active_queue="queue")
def queue(provider, **stream):
    return {ENTITY:{"active":True,"queue_id":"queue","current_item":{
        "media_item":{"uri":"library://track/1","name":"Demo","media_type":"track"},
        "stream_details":{"provider":provider,**stream}},
        "next_item":{"stream_details":{"provider":"spotify--other"}}}}

class MediaTests(unittest.TestCase):
    def test_subsonic_current_not_next(self):
        q=media.queue_details(queue("opensubsonic--example",content_type="flac",sample_rate=96000,bit_depth=24),ENTITY,ma())
        actual=media.detect(ma(),state(source="DLNA"),q)
        self.assertEqual(actual["key"],"subsonic")
        self.assertEqual(actual["quality"],"FLAC / 96 kHz / 24-bit")
        self.assertEqual(actual["route"],"ma_queue")
    def test_spotify_queue(self):
        self.assertEqual(media.queue_details(queue("spotify--example"),ENTITY,ma())["key"],"spotify")
    def test_external(self):
        for attrs,key in [
            ({"app_id":"spotify","source":"Spotify"},"spotify"),
            ({"app_id":"soundcloud"},"soundcloud"),
            ({"app_id":"external","media_content_id":"https://example.invalid/library/parts/123/file.flac?X-Plex-Token=FAKE"},"plex"),
            ({"media_content_id":"https://icecast.example.invalid/radio"},"radio"),
            ({"media_content_id":"library://radio/15","app_id":"music_assistant"},"radio")]:
            result=media.detect(state(**attrs),None)
            self.assertEqual(result["key"],key)
            self.assertNotIn("FAKE",str(result))
    def test_fallback(self):
        for primary in (None,state("unavailable"),state("idle"),state("paused",source="Spotify"),state(source="External source")):
            result=media.detect(primary,state(source="Spotify"))
            self.assertEqual((result["key"],result["route"]),("spotify","fallback"))
        self.assertEqual(media.detect(ma(),state(source="DLNA"))["key"],"music_assistant")
        self.assertEqual(media.detect(None,state("off"))["route"],"none")
    def test_stale(self):
        q=queue("spotify--sample")
        q[ENTITY]["current_item"]["media_item"].update(uri="library://track/2",name="Other")
        self.assertIsNone(media.queue_details(q,ENTITY,ma()))
        q[ENTITY]["active"]=False
        self.assertIsNone(media.queue_details(q,ENTITY,ma()))
    def test_signature(self):
        a=ma()
        k=media.signature(a)
        a.attributes["media_position"]=5
        self.assertEqual(media.signature(a),k)
        a.attributes["media_title"]="Other"
        self.assertNotEqual(media.signature(a),k)
    def test_direct_conflict(self):
        result=media.detect(ma(),state(source="Spotify",media_title="Other"),{"key":"subsonic","quality":"FLAC"})
        self.assertEqual(result["route"],"fallback")
    def test_radio_queue(self):
        q=queue("radio_browser--sample")
        q[ENTITY]["current_item"]["media_item"]["media_type"]="radio"
        self.assertEqual(media.queue_details(q,ENTITY,ma())["key"],"radio")

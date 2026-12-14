import unittest

from workflow.intent import suggest


class IntentTests(unittest.TestCase):
    def test_explicit_request_overrides_changes(self):
        cases = [
            ("新建", ["CREATE"], []),
            ("调慢嘴巴张开", ["MOTION"], ["mouth"]),
            ("只看预览，别打包", ["PREVIEW"], []),
            ("修改卡名", ["EDIT"], []),
            ("改画手部并发布", ["EDIT", "RELEASE"], ["hand"]),
            ("肚子眼睛改成左右打开", ["MOTION"], ["eye"]),
            ("重新打包", ["RELEASE"], []),
            ("不用重画，翅膀从下往上展开", ["MOTION"], ["wing"]),
            ("先预览嘴巴张开再预览眼睛，暂时不发布", ["PREVIEW"], ["mouth", "eye"]),
            ("触手摆动，双球旋转，调整镜头速度再预览", ["MOTION", "PREVIEW"], ["tendril", "orb", "camera"]),
        ]
        for request, scope, focus in cases:
            with self.subTest(request=request):
                result = suggest(request, has_art=True, has_rig=True, changed={"art", "motion", "package"})
                self.assertEqual(result["mode"], scope[0])
                self.assertEqual(result["scope"], scope)
                self.assertEqual(result["focus"], focus)
                self.assertTrue(result["reason"])

    def test_vague_request_uses_state_without_initiating_release(self):
        cases = [
            (False, False, set(), ["CREATE"]),
            (True, False, set(), ["EDIT"]),
            (True, True, {"motion"}, ["MOTION"]),
            (True, True, {"card"}, ["EDIT"]),
            (True, True, {"rig", "art", "motion"}, ["EDIT", "MOTION"]),
            (True, True, {"docs", "package"}, ["PREVIEW"]),
            (True, True, set(), ["PREVIEW"]),
        ]
        for art, rig, changed, expected in cases:
            with self.subTest(art=art, rig=rig, changed=changed):
                result = suggest("继续", has_art=art, has_rig=rig, changed=changed)
                self.assertEqual(result["scope"], expected)
                self.assertEqual(result["mode"], expected[0])

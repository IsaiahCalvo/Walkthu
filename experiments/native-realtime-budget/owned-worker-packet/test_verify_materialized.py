# SPDX-License-Identifier: MIT
# Authored emitted-code marker falsifiers only. UNRUN; not an asset/runtime test.
import unittest
from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
spec=spec_from_file_location('owned_packet_verify',Path(__file__).with_name('verify-materialized.py'));mod=module_from_spec(spec);spec.loader.exec_module(mod)
GOOD='function ownReceivedWorkerPacket(value) { throw Error("worker-noncanonical-clone-array-keys worker-noncanonical-clone-property"); } session.process(ownReceivedWorkerPacket(data.packet));'
class BundleMarkers(unittest.TestCase):
 def test_actual_style_definition_and_call(self):mod.require_helper_in_emitted_worker(GOOD)
 def test_bundler_numeric_rename(self):mod.require_helper_in_emitted_worker(GOOD.replace('ownReceivedWorkerPacket','ownReceivedWorkerPacket2').replace('data.packet','data2.packet'))
 def test_unused_helper_definition_is_insufficient(self):
  with self.assertRaises(AssertionError):mod.require_helper_in_emitted_worker(GOOD.replace('session.process(ownReceivedWorkerPacket(data.packet));',''))
 def test_missing_helper_marker_fails(self):
  with self.assertRaises(AssertionError):mod.require_helper_in_emitted_worker(GOOD.replace('worker-noncanonical-clone-property','old-default-cloner'))
if __name__=='__main__':unittest.main()

import io,json,select,struct,subprocess,sys,tempfile,unittest
from pathlib import Path
import cv2,numpy as np
from producer import camera_rows,transform
class Producer(unittest.TestCase):
 def test_fixed_transform_constants_and_dimensions(self):
  for w,h in [(160,120),(320,240),(512,384)]:
   for v,expected in [(0,0),(255,0),(256,1),(65535,255)]:
    result=transform(np.full((512,512),v,dtype=np.uint16),w,h);self.assertEqual(result.shape,(h,w));self.assertTrue(np.all(result==expected))
 def test_source_prefix_preserves_large_ns_and_rejects_short_sequence(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'index.csv';p.write_text('1500000000000000001,a.png\n1500000000050000001,b.png\n');rows=camera_rows(p,2);self.assertEqual(rows[0]['source_ns'],'1500000000000000001');self.assertEqual(rows[1]['source_camera_index'],1)
   with self.assertRaises(ValueError):camera_rows(p,3)
 def test_index_cap_is_enforced_during_iteration(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'index.csv';p.write_text(''.join(f'{i+1},a.png\n'for i in range(20001)))
   with self.assertRaisesRegex(ValueError,'Source count cap'):camera_rows(p,121)
 def test_real_producer_cannot_decode_next_frame_without_ACK(self):
  with tempfile.TemporaryDirectory()as d:
   root=Path(d);data=root/'mav0/cam0/data';data.mkdir(parents=True);cv2.imwrite(str(data/'a.png'),np.full((512,512),32768,dtype=np.uint16));(root/'mav0/cam0/data.csv').write_text(''.join(f'{1500000000000000001+i*50000000},a.png\n'for i in range(121)))
   child=subprocess.Popen([sys.executable,str(Path(__file__).with_name('producer.py')),str(root),'320','240','121','frozen'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
   try:
    length=struct.unpack('<I',child.stdout.read(4))[0];header=json.loads(child.stdout.read(length));pixels=child.stdout.read(header['data_bytes']);self.assertEqual(len(pixels),320*240);self.assertEqual(header['source_ns'],'1500000000000000001')
    self.assertFalse(select.select([child.stdout],[],[],.03)[0]);child.stdin.write(b'X');child.stdin.flush();self.assertNotEqual(child.wait(timeout=3),0)
   finally:
    if child.poll()is None:child.kill();child.wait()
    child.stdin.close();child.stdout.close();child.stderr.close()
if __name__=='__main__':unittest.main()

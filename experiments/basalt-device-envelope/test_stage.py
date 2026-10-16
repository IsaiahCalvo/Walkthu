"""Original authored timestamp/bytes tests; no public sensor rows or candidate."""
import tempfile,unittest
from pathlib import Path
from stage import camera_selection,image_identity,retain,sha,stage

def source(times):return b'#time,wx,wy,wz,ax,ay,az\r\n'+b''.join(str(t).encode()+b',1,2,3,4,5,6\r\n'for t in times)
class StageTests(unittest.TestCase):
 def setUp(self):self.tmp=tempfile.TemporaryDirectory(prefix='walkthu-envelope-');self.root=Path(self.tmp.name)
 def tearDown(self):self.tmp.cleanup()
 def run_case(self,data,case):
  p=self.root/'source.csv';p.write_bytes(data);out=self.root/'retained.csv';indices=self.root/'indices.csv';result=retain(p,out,indices,case);return result,out.read_bytes(),indices.read_text()
 def test_baseline_exact_bytes_including_headers_crlf_and_high_ns(self):
  data=source([1234567890123456789+i*5000000 for i in range(12)]);r,out,_=self.run_case(data,'source-200-baseline');self.assertEqual(data,out);self.assertEqual(r['source_csv_sha256'],r['retained_csv_sha256']);self.assertEqual(r['dropped_samples'],0)
 def test_100hz_retains_causally_from_last_retained_not_modulo_or_future(self):
  base=1234567890123456789;times=[base+i for i in [0,4900000,9900000,15000000,20000000,25000000,30000000]];r,out,indices=self.run_case(source(times),'retained-100');self.assertEqual(r['retained_samples'],3);self.assertEqual([int(x.split(',')[0])for x in indices.splitlines()[1:]],[0,3,5]);
 def test_20hz_keeps_exact_boundary_and_preserves_large_source_integers(self):
  base=1234567890123456789;times=[base+i for i in [0,49999999,50000000,99999999,100000000]];r,out,indices=self.run_case(source(times),'retained-20');self.assertEqual(r['retained_samples'],3);self.assertEqual([int(x.split(',')[0])for x in indices.splitlines()[1:]],[0,2,4]);self.assertEqual(r['retained_intervals']['gaps_above20ms'],2)
 def test_no_averaging_or_numeric_reformat(self):
  data=b'#header\n1000000000,1e-3,-0.0,3.14159,4,5,6\n1005000000,9,9,9,9,9,9\n1010000000,1,2,3,4,5,6\n';r,out,_=self.run_case(data,'retained-100');self.assertIn(b'1e-3,-0.0,3.14159',out);self.assertNotIn(b',9,9,9',out);self.assertEqual(r['retained_samples'],2)
 def test_unknown_case_and_duplicate_clock_fail_without_success(self):
  for case,data in [('bad',source([1,2])),('retained-20',source([1,1]))]:
   with tempfile.TemporaryDirectory()as folder:
    p=Path(folder)/'src';p.write_bytes(data)
    with self.assertRaises(ValueError):retain(p,Path(folder)/'out',Path(folder)/'indices',case)
 def test_nonfinite_and_noncanonical_clock_rejected(self):
  for data in [b'01,1,2,3,4,5,6\n',b'9223372036854775808,1,2,3,4,5,6\n',b'1,nan,2,3,4,5,6\n',b'1,1,2\n']:
   with tempfile.TemporaryDirectory()as folder:
    p=Path(folder)/'src';p.write_bytes(data)
    with self.assertRaises(ValueError):retain(p,Path(folder)/'out',Path(folder)/'indices','retained-20')
 def test_existing_output_not_overwritten(self):
  p=self.root/'src';p.write_bytes(source([1,2]));out=self.root/'out';out.write_bytes(b'prior')
  with self.assertRaises(ValueError):retain(p,out,self.root/'indices','source-200-baseline')
  self.assertEqual(out.read_bytes(),b'prior')
 def test_camera_selection_exact125ms_causal_boundary(self):
  p=self.root/'camera.csv';p.write_text('#timestamp,filename\n1000000000,a.png\n1124999999,b.png\n1125000000,c.png\n1250000000,d.png\n');all_times,selected=camera_selection(p);self.assertEqual(len(all_times),4);self.assertEqual(selected,[1000000000,1125000000,1250000000])
 def test_stage_exposes_only_camera_and_retained_imu_no_gt(self):
  dataset=self.root/'dataset';(dataset/'mav0/cam0/data').mkdir(parents=True);(dataset/'mav0/imu0').mkdir();(dataset/'mav0/gt').mkdir();(dataset/'mav0/gt/data.csv').write_text('not candidate input');(dataset/'mav0/cam0/data.csv').write_text('#timestamp,filename\n1000000000,a.png\n');(dataset/'mav0/imu0/data.csv').write_bytes(source([1000000000,1050000000]));r=stage(dataset,self.root/'stage','retained-20');self.assertFalse((self.root/'stage/mav0/gt').exists());self.assertTrue((self.root/'stage/mav0/cam0/data').is_symlink());self.assertEqual(r['retained_samples'],2)
 def test_selected_image_identity_changes_only_with_selected_source_bytes(self):
  dataset=self.root/'images';folder=dataset/'mav0/cam0/data';folder.mkdir(parents=True);(dataset/'mav0/cam0/data.csv').write_text('1000000000,a.png\n1050000000,b.png\n');(folder/'a.png').write_bytes(b'authored-a');(folder/'b.png').write_bytes(b'authored-b')
  a=image_identity(dataset,[1000000000],self.root/'before');(folder/'b.png').write_bytes(b'unselected-change');b=image_identity(dataset,[1000000000],self.root/'same');self.assertEqual(a,b)
  (folder/'a.png').write_bytes(b'selected-change');c=image_identity(dataset,[1000000000],self.root/'after');self.assertNotEqual(a['selected_image_manifest_sha256'],c['selected_image_manifest_sha256'])
if __name__=='__main__':unittest.main()

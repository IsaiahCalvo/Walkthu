"""MIT authored raster/selection/pairing controls. No public files are opened."""
import importlib.util
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('envelope_producer', HERE/'producer.py')
producer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(producer)


class EnvelopeControls(unittest.TestCase):
    def test_actual_aspect_preserving_dimensions_and_no_upsampling(self):
        for w, h, expected in [(512,512,(120,120)),(640,480,(160,120)),(640,360,(160,90)),(120,640,(22,120)),(80,70,(80,70))]:
            self.assertEqual(producer.native_grid(w,h,[0,0,w,h])[:2], expected)

    def test_integer_nearest_origin_and_crop_bounds(self):
        w,h,xs,ys=producer.native_grid(644,484,[2,2,642,482])
        self.assertEqual((w,h),(160,120)); self.assertEqual(xs,[4+4*i for i in range(160)]); self.assertEqual(ys,[4+4*i for i in range(120)])
        for crop in ([0,0,0,10],[-1,0,10,10],[0,0,645,480]):
            with self.assertRaises(ValueError): producer.native_grid(644,484,crop)

    def test_noninteger_grid_is_not_affine_and_nominal_error_is_bounded(self):
        _,_,xs,ys=producer.native_grid(512,512,[0,0,512,512]); q=512/120
        self.assertEqual(xs,ys); self.assertEqual(xs[:5],[2,6,10,14,19])
        self.assertEqual(set(b-a for a,b in zip(xs,xs[1:])),{4,5})
        errors=[actual-(q*(i+.5)-.5)for i,actual in enumerate(xs)]
        self.assertTrue(all(abs(x)<=.500000000001 for x in errors)); self.assertGreater(max(abs(x)for x in errors),.49)

    def test_nearest_u16_conversion_is_not_area_averaging(self):
        import numpy as np
        stripes=((np.indices((512,512))[1]%2)*65535).astype(np.uint16)
        original=stripes.copy(); out=producer.transform(stripes)
        self.assertEqual(out.shape,(120,120)); self.assertEqual(set(np.unique(out)),{0,255})
        self.assertTrue(np.array_equal(stripes,original))
        self.assertTrue(np.array_equal(out,producer.transform((stripes//256*256).astype(np.uint16))))

    def test_fixed_authored10hz_selection_and_exact_causal_prefix(self):
        nominal,prefix=producer.selection('nominal'),producer.selection('prefix')
        self.assertEqual((len(nominal),nominal[0],nominal[-1]),(201,0,400))
        self.assertEqual(len(prefix),101); self.assertEqual(prefix,nominal[:101]); self.assertEqual(producer.selection('frozen'),[0,2])
        self.assertEqual(producer.selection('empty'),[0])
        with self.assertRaises(ValueError):producer.selection('later-window')

    def test_prospective_cap_changes_only_size_rule_and_retains_nearest_nonaffinity(self):
        import numpy as np
        for profile, side, expected in [('current120',120,(160,120)),('prospective240',240,(320,240))]:
            w,h,xs,ys=producer.native_grid(512,512,[0,0,512,512],profile)
            self.assertEqual((w,h),(side,side)); self.assertEqual(xs,ys)
            self.assertEqual(producer.native_grid(640,480,[0,0,640,480],profile)[:2],expected)
            q=512/side
            self.assertTrue(all(abs(actual-(q*(i+.5)-.5))<=.500000000001 for i,actual in enumerate(xs)))
            stripes=((np.indices((512,512))[1]%2)*65535).astype(np.uint16)
            out=producer.transform(stripes,profile)
            self.assertEqual(out.shape,(side,side)); self.assertEqual(set(np.unique(out)),{0,255})
        with self.assertRaises(ValueError):producer.native_grid(512,512,[0,0,512,512],'tuned-profile')

    def test_original_first_later_IMU_pairing_retains_all_intermediate_rows(self):
        original=producer.load('authored_original_pairing',HERE.parent/'native-worker-vio/public-observer-check/producer.py')
        cameras=[{'source_ns':str(20_000_000+i*100_000_000)}for i in range(3)]
        rows=[[str(i*5_000_000),'0.1','0.2','0.3','0.4','0.5','9.81']for i in range(50)]
        batches=list(original.paired_batches(cameras,rows)); ordinals=[]
        self.assertEqual([len(x[1])for x in batches],[12,40,40])
        for camera,records in batches:
            self.assertGreater(int(records[-1]['sourceClock']['value']),int(camera['source_ns']))
            self.assertLessEqual(int(records[-1]['sourceClock']['value'])-int(camera['source_ns']),5_000_000)
            ordinals.extend(x['ordinal']for x in records)
        self.assertEqual(ordinals,list(range(92)))


if __name__=='__main__':unittest.main()

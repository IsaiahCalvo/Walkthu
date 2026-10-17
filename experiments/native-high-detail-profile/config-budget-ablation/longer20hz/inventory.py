"""MIT. Existing public metadata + opaque hashes only; no PNG decode, vectors, poses or GT."""
from pathlib import Path
import bisect,hashlib,json,os,struct,time
START=time.monotonic();H=Path(__file__).resolve().parent;os.sched_setaffinity(0,{2});BASE=H.parent
base=json.loads((BASE/'plan.json').read_text());data=Path(base['dataRoot'])
def pin(p):
 p=Path(p).absolute();h=hashlib.sha256();size=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):
   if time.monotonic()-START>120:raise TimeoutError('source-inventory120')
   size+=len(b);h.update(b)
 return{'path':str(p),'realpath':str(p.resolve()),'bytes':size,'sha256':h.hexdigest()}
camera=[]
with Path(base['sourceCsvs']['cameraIndex']['path']).open()as f:
 for line in f:
  if not line.strip()or line.startswith('#'):continue
  timestamp,name=line.rstrip('\r\n').split(',');assert timestamp.isdecimal()and Path(name).name==name and name.endswith('.png')
  ns=int(timestamp);assert not camera or ns>camera[-1][0];camera.append((ns,name))
assert len(camera)>=601
imu=[]
with Path(base['sourceCsvs']['imuIndex']['path']).open()as f:
 for line in f:
  if not line.strip()or line.startswith('#'):continue
  # Deliberately do not parse six source vector fields.
  token=line.partition(',')[0];assert token.isdecimal();ns=int(token);assert not imu or ns>imu[-1];imu.append(ns)
assert imu and imu[-1]>camera[600][0]
images=[]
for i,(ns,name)in enumerate(camera[:601]):
 p=data/'mav0/cam0/data'/name
 with p.open('rb')as f:header=f.read(33)
 assert header[:8]==b'\x89PNG\r\n\x1a\n'and header[12:16]==b'IHDR'and struct.unpack('>II',header[16:24])==(512,512)and header[24:26]==bytes([16,0])
 images.append({'sourceIndex':i,'sourceNs':str(ns),**pin(p)})
for i in range(401):assert images[i]['sha256']==base['sourceImages'][i]['sha256']and images[i]['bytes']==base['sourceImages'][i]['bytes']
cached={};missing=[]
for i,(_,name)in enumerate(camera):
 p=data/'mav0/cam0/data'/name
 if p.is_file():cached[i]=p.stat().st_size
 else:missing.append(i)
previous=-1;batches=[]
for i,(target,_)in enumerate(camera[:601]):
 later=bisect.bisect_right(imu,target);assert later<len(imu);rows=later-previous;assert rows>0;batches.append({'sourceIndex':i,'firstCsvOrdinal':previous+1,'lastCsvOrdinal':later,'pairedRows':rows,'rawAccelGyroRecords':2*rows,'firstLaterNs':str(imu[later])});previous=later
maxraw=max(x['rawAccelGyroRecords']for x in batches);assert maxraw<=64
acq=Path('/workspace/scratch/indoor-runtime/experiments/basalt-public-replay/dataset-acquisition.json');meta=json.loads(acq.read_text());archive=Path('/workspace/scratch/basalt-public-replay-external/dataset-room1_512_16.tar')
artifact={k:pin(v['path'])for k,v in base['artifacts'].items()};licenses=[{**x,'current':pin(x['path'])}for x in base['licenses']]
for k,v in artifact.items():assert v['sha256']==base['artifacts'][k]['sha256']
for x in licenses:assert x['current']['sha256']==x['sha256']
result={'schema':'high-detail-longer20Hz-cached-source-inventory/v1','scope':'source metadata/opaque file hashes, no scientific evaluation','cameraCsv':pin(base['sourceCsvs']['cameraIndex']['path']),'imuCsv':pin(base['sourceCsvs']['imuIndex']['path']),'cameraExport':{'rows':len(camera),'firstNs':str(camera[0][0]),'lastNs':str(camera[-1][0]),'sourceSpanNs':str(camera[-1][0]-camera[0][0]),'cachedImageFiles':len(cached),'cachedImageBytes':sum(cached.values()),'missingImageIndices':missing},'imuTimestampExport':{'rows':len(imu),'firstNs':str(imu[0]),'lastNs':str(imu[-1]),'vectorsParsed':False},'selected601':{'firstIndex':0,'lastIndex':600,'count':601,'firstNs':str(camera[0][0]),'lastNs':str(camera[600][0]),'sourceSpanNs':str(camera[600][0]-camera[0][0]),'compressedExistingImageBytes':sum(x['bytes']for x in images),'PNGMetadata':'all601 IHDR512x512/16bit/grayscale; no decompression','all601OpaquePins':images,'first401ExactlyMatchCurrentConfig15SourcePlan':True,'additional200Pins':'new current opaque identity from existing historically checksummed extraction, not a fresh whole-archive rehash','maximumSourceRawRecordsPerFrame':maxraw,'minimumSourceRawRecordsPerFrame':min(x['rawAccelGyroRecords']for x in batches),'maximumSelectedRawImuGapNs':max(b-a for a,b in zip(imu[:previous+1],imu[1:previous+1])),'requiredLastImuCsvOrdinal':previous,'requiredFirstLaterNs':str(imu[previous]),'raw64Admission':True,'IMUValuesNotParsed':True},'archiveHistoricalProvenance':{'metadata':pin(acq),'url':meta['url'],'publisherBytes':meta['publisher_bytes'],'publisherMd5':meta['publisher_md5'],'historicalObservedSha256':meta['observed_sha256'],'archiveCurrentlyPresent':archive.is_file(),'currentArchiveBytes':archive.stat().st_size if archive.is_file()else None,'archivePath':str(archive),'archiveRealpath':str(archive.resolve()),'archiveBodyRehashedNow':False,'license':meta['license'],'attribution':meta['attribution']},'closedCurrentVariant':{'sourcePlan':pin(BASE/'plan.json'),'runtimePlan':pin(BASE/'runtime-plan.json'),'artifacts':artifact,'derivedProfiles':base['derivedProfiles'],'derivedFilesSha256':base['derivedFilesSha256'],'processing':base['processing']['source20Hz'],'tools':base['tools'],'producerInputs':base['producerInputs'],'licenses':licenses,'sourceInputs':base['sourceInputs']},'current201And101Baselines':{'sealedPublication':pin(BASE/'results/runtime-corrected/publication.json'),'sealedOutput':pin(BASE/'results/runtime-corrected/external-output-seal.json'),'readinessMethod':pin(BASE/'readiness/plan.json'),'readinessPublication':pin(BASE/'readiness/results/completed/publication.json')},'newNetworkBytes':0,'newExtractionBytes':0,'newDataCopies':0,'newPngDecode':False,'posesOrGTRead':False,'inventorySeconds':time.monotonic()-START}
(H/'inventory.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'cameraRows':len(camera),'cachedCameraFiles':len(cached),'imuRows':len(imu),'selected601Bytes':result['selected601']['compressedExistingImageBytes'],'sourceSpanNs':result['selected601']['sourceSpanNs'],'rawBatchMinMax':[result['selected601']['minimumSourceRawRecordsPerFrame'],maxraw],'firstLaterCovered':True,'inventorySha256':hashlib.sha256((H/'inventory.json').read_bytes()).hexdigest(),'seconds':time.monotonic()-START}))

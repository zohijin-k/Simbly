"""Deterministic schema/fixture authoring; no external hardware data."""
import json
from pathlib import Path
root = Path(__file__).resolve().parents[1]
def write(path, value):
    (root / path).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
def ref(name): return {'$ref': '#/$defs/' + name}
def obj(properties, required=None): return {'type': 'object', 'properties': properties, 'required': list(properties) if required is None else required, 'additionalProperties': False}
def arr(item): return {'type': 'array', 'items': item}
def enum(*xs): return {'type': 'string', 'enum': list(xs)}
s = {'type':'string', 'minLength':1, 'maxLength':200}
i = {'type':'integer', 'minimum':1, 'maximum':1000}
u = {'type':'string', 'pattern':'^(0|[1-9][0-9]{0,29})$'}
time = {'type':'string','format':'date-time'}
nullable = lambda v: {'anyOf':[v,{'type':'null'}]}
D = {}
D['ComponentCategory'] = enum('CPU','GPU','Motherboard','Memory','Storage','PSU','Case','Cooler')
D['SpecValue'] = {'oneOf':[obj({'state':{'const':'Known'},'value':{'oneOf':[s,{'type':'integer','minimum':0,'maximum':9007199254740991},{'type':'boolean'},arr(s)]},'evidenceRefs':{'type':'array','items':s,'minItems':1}}), *[obj({'state':{'const':st},'reason':s}) for st in ['Unknown','Unsupported','NotApplicable']]]}
D['ComponentSpecification'] = {'type':'object','additionalProperties':ref('SpecValue')}
D['ComponentSKU'] = obj({'id':s,'category':ref('ComponentCategory'),'manufacturer':s,'mpn':s,'displayName':s,'chipFamilyId':s})
D['Component'] = obj({'id':s,'sku':ref('ComponentSKU'),'dataVersion':s,'sourceRef':s,'isFixture':{'const':True},'specs':ref('ComponentSpecification')})
D['DataSource'] = obj({'id':s,'title':s,'dataClass':{'const':'fixture'},'attribution':s,'createdAt':time,'rights':obj({'store':{'const':True},'derive':{'const':True},'redistribute':{'const':True}})})
D['PriceObservation'] = obj({'id':s,'componentVersionId':s,'amountMinor':u,'currency':{'const':'KRW'},'sourceRef':s,'observedAt':time,'datasetVersion':s,'isFixture':{'const':True},'taxScope':{'const':'fixture-inclusive'},'shippingScope':{'const':'excluded'}})
D['BuildComponent'] = obj({'id':s,'slotKey':ref('ComponentCategory'),'componentVersionId':s,'componentSnapshot':ref('Component'),'priceSnapshot':nullable(ref('PriceObservation')),'quantity':i})
D['Snapshot'] = obj({'schemaVersion':{'const':'1.0.0'},'dataClass':{'const':'fixture'},'catalogVersion':s,'priceDatasetVersion':s,'installations':{'type':'array','items':ref('BuildComponent'),'maxItems':8}})
D['Selection'] = obj({'slotKey':ref('ComponentCategory'),'componentVersionId':s,'quantity':i})
D['EvaluationContext'] = obj({'schemaVersion':{'const':'1.0.0'},'engineVersion':s,'rulesetVersion':s,'catalogVersion':s,'priceDatasetVersion':s,'inputHash':s,'evaluatedAt':time})
D['CompatibilityRule'] = obj({'id':s,'version':s,'requiredFields':arr(s),'severity':enum('info','warning','error'),'explanationCode':s})
D['CompatibilityResult'] = obj({'ruleId':s,'status':enum('Compatible','Incompatible','Warning','Unknown','NotApplicable'),'severity':enum('info','warning','error'),'relatedInstallationIds':arr(s),'evidenceRefs':arr(s),'explanationCode':s,'explanationArgs':{'type':'object','additionalProperties':True},'missingFields':arr(s),'suggestedResolution':arr(s),'scope':s})
D['CompatibilityReport'] = obj({'complete':{'type':'boolean'},'aggregateStatus':enum('Compatible','Incompatible','Warning','Unknown','NotApplicable'),'results':arr(ref('CompatibilityResult')),'coverage':obj({k:{'type':'integer','minimum':0} for k in ['applicable','known','unknown','notApplicable']}),'limitations':arr(s)})
D['PriceReport'] = obj({'knownSubtotal':u,'currency':{'const':'KRW'},'missing':arr(s),'isComplete':{'type':'boolean'},'isFixture':{'const':True}})
D['Evaluation'] = obj({'context':ref('EvaluationContext'),'compatibility':ref('CompatibilityReport'),'price':ref('PriceReport')})
D['Build'] = obj({'id':s,'name':s,'createdAt':time})
D['BuildBranch'] = obj({'id':s,'buildId':s,'name':s,'baseRevisionId':s,'headRevisionId':s,'createdAt':time})
D['BuildRevision'] = obj({'id':s,'buildId':s,'branchId':s,'parentRevisionId':nullable(s),'createdAt':time,'message':s,'contentHash':s,'snapshot':ref('Snapshot'),'evaluation':ref('Evaluation')})
D['DiffEntry'] = obj({'slotKey':ref('ComponentCategory'),'before':nullable(ref('BuildComponent')),'after':nullable(ref('BuildComponent'))})
D['BuildDiff'] = obj({'mode':{'const':'Historical'},'dataClass':{'const':'fixture'},'added':arr(ref('DiffEntry')),'removed':arr(ref('DiffEntry')),'replaced':arr(ref('DiffEntry')),'unchanged':arr(ref('DiffEntry')),'costDelta':nullable({'type':'string','pattern':'^-?(0|[1-9][0-9]*)$'}),'costDeltaReason':nullable(s),'compatibilityDelta':arr(obj({'ruleId':s,'before':s,'after':s})),'contextChanged':{'type':'boolean'},'limitations':arr(s)})
D['ErrorResponse'] = obj({'code':s,'message':s,'fieldErrors':arr(obj({'path':s,'code':s})),'requestId':s,'retryable':{'type':'boolean'}})
D['Dataset'] = obj({'schemaVersion':{'const':'1.0.0'},'datasetVersion':s,'dataClass':{'const':'fixture'},'sources':arr(ref('DataSource')),'components':arr(ref('Component')),'prices':arr(ref('PriceObservation')),'scenarios':{'type':'object','additionalProperties':arr(ref('Selection'))}})
write('datasets/schemas/contracts.schema.json', {'$schema':'https://json-schema.org/draft/2020-12/schema','$id':'https://simbly.local/schemas/1.0.0/contracts.json','title':'SimblyContracts','$defs':D,**ref('Dataset')})
# Every spec carries explicit evidence or absence; fictitious names avoid SKU confusion.
version='fixture-1.0.0'; source='source-simbly-authored-v1'; stamp='2026-11-25T00:00:00Z'
components=[]; prices=[]
def component(id, cat, name, cost, specs, chip='fixture-generic'):
    components.append({'id':id+'@1','sku':{'id':id,'category':cat,'manufacturer':'Simbly Fictional Lab','mpn':id.upper(),'displayName':name+' · Fixture','chipFamilyId':chip},'dataVersion':version,'sourceRef':source,'isFixture':True,'specs':{k:({'state':'Known','value':v,'evidenceRefs':[source]} if v is not None else {'state':'Unknown','reason':'Deliberately omitted fixture specification'}) for k,v in specs.items()}})
    prices.append({'id':'price-'+id+'-v1','componentVersionId':id+'@1','amountMinor':str(cost),'currency':'KRW','sourceRef':source,'observedAt':stamp,'datasetVersion':version,'isFixture':True,'taxScope':'fixture-inclusive','shippingScope':'excluded'})
component('cpu-a','CPU','Lab CPU A',210000,{'socket':'LAB-A','supportedMemoryGenerations':['DDR5'],'memoryMaxBytes':str(128*2**30),'powerLimitMw':'88000'})
component('cpu-b','CPU','Lab CPU B',180000,{'socket':'LAB-B','supportedMemoryGenerations':['DDR4'],'memoryMaxBytes':str(64*2**30),'powerLimitMw':'110000'})
component('board-a','Motherboard','Lab Board A',160000,{'socket':'LAB-A','memoryGeneration':'DDR5','dimmSlots':4,'maxCapacityBytes':str(128*2**30),'formFactor':'ATX'})
component('board-b','Motherboard','Lab Board B',120000,{'socket':'LAB-B','memoryGeneration':'DDR4','dimmSlots':2,'maxCapacityBytes':str(32*2**30),'formFactor':'MicroATX'})
component('board-small','Motherboard','Lab Board Compact',145000,{'socket':'LAB-A','memoryGeneration':'DDR5','dimmSlots':2,'maxCapacityBytes':str(32*2**30),'formFactor':'MicroATX'})
component('memory-a','Memory','Lab DDR5 Kit 32 GiB',90000,{'generation':'DDR5','moduleCount':2,'capacityPerModuleBytes':str(16*2**30),'totalCapacityBytes':str(32*2**30)})
component('memory-b','Memory','Lab DDR4 Kit 32 GiB',60000,{'generation':'DDR4','moduleCount':2,'capacityPerModuleBytes':str(16*2**30),'totalCapacityBytes':str(32*2**30)})
component('memory-huge','Memory','Lab DDR5 Kit 256 GiB',490000,{'generation':'DDR5','moduleCount':8,'capacityPerModuleBytes':str(32*2**30),'totalCapacityBytes':str(256*2**30)})
component('gpu-a','GPU','Lab G1 Short',330000,{'lengthUm':'260000','recommendedPsuMw':'550000'},'LAB-G1')
component('gpu-long','GPU','Lab G1 Long OC',430000,{'lengthUm':'370000','recommendedPsuMw':'750000'},'LAB-G1')
component('gpu-unknown','GPU','Lab G1 Undocumented',310000,{'lengthUm':None,'recommendedPsuMw':'550000'},'LAB-G1')
component('storage-a','Storage','Lab SSD 1 TB',80000,{'capacityBytes':'1000000000000','bus':'PCIe','protocol':'NVMe'})
component('psu-a','PSU','Lab PSU 650 W',85000,{'ratedDcPowerMw':'650000'})
component('psu-weak','PSU','Lab PSU 400 W',45000,{'ratedDcPowerMw':'400000'})
component('psu-strong','PSU','Lab PSU 850 W',120000,{'ratedDcPowerMw':'850000'})
component('case-a','Case','Lab Case Standard',75000,{'supportedBoardForms':['ATX','MicroATX'],'maxGpuLengthUm':'330000','maxCoolerHeightUm':'165000'})
component('case-small','Case','Lab Case Small',55000,{'supportedBoardForms':['MicroATX'],'maxGpuLengthUm':'240000','maxCoolerHeightUm':'140000'})
component('cooler-a','Cooler','Lab Cooler Standard',35000,{'supportedSockets':['LAB-A','LAB-B'],'heightUm':'155000'})
component('cooler-tall','Cooler','Lab Cooler Tall',65000,{'supportedSockets':['LAB-B'],'heightUm':'190000'})
valid=[{'slotKey':c,'componentVersionId':id+'@1','quantity':1} for c,id in [('CPU','cpu-a'),('GPU','gpu-a'),('Motherboard','board-a'),('Memory','memory-a'),('Storage','storage-a'),('PSU','psu-a'),('Case','case-a'),('Cooler','cooler-a')]]
def replace(**kw): return [{**x,'componentVersionId':kw.get(x['slotKey'],x['componentVersionId'].split('@')[0])+'@1'} for x in valid]
scenarios={'valid':valid,'socketMismatch':replace(Motherboard='board-b'),'ramGeneration':replace(Memory='memory-b'),'memoryCapacity':replace(Memory='memory-huge'),'gpuLength':replace(GPU='gpu-long'),'coolerHeight':replace(Cooler='cooler-tall'),'formFactor':replace(Case='case-small'),'psuWarning':replace(PSU='psu-weak'),'unknown':replace(GPU='gpu-unknown'),'compound':replace(Motherboard='board-b',GPU='gpu-long',Case='case-small',Cooler='cooler-tall'),'incomplete':valid[:2]}
write('datasets/fixtures/hardware.json',{'schemaVersion':'1.0.0','datasetVersion':version,'dataClass':'fixture','sources':[{'id':source,'title':'Simbly self-authored fictional fixtures','dataClass':'fixture','attribution':'Created for Simbly development. No real products, prices or measured performance.','createdAt':stamp,'rights':{'store':True,'derive':True,'redistribute':True}}],'components':components,'prices':prices,'scenarios':scenarios})

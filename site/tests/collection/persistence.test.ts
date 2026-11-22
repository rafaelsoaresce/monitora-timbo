import {afterEach,it,expect,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import raw from '../fixtures/stations.json';
import weather from '../fixtures/forecast.json';
import {MonitorRepository} from '../../lib/data/repository';
import {collectScheduledSlot} from '../../lib/collection/collector';
import {stationCycleStart,nextStationRefresh} from '../../lib/data/schedule';
import {readSavedDashboard,readSavedHistory} from '../../lib/data/saved-readers';
const dirs:string[]=[];
const path=()=>{const d=mkdtempSync(join(tmpdir(),'monitora-'));dirs.push(d);return join(d,'monitor.sqlite');};
afterEach(()=>{vi.unstubAllGlobals();for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
const at=new Date('2026-10-15T21:35:00Z');
it('persists_hourly_forecast_across_reopen_using_the_existing_collection',async()=>{
 const file=path();let repo=new MonitorRepository(file);
 const payload={...weather,hourly_units:{temperature_2m:'°C',precipitation:'mm',precipitation_probability:'%',weather_code:'wmo code'},hourly:{time:['2026-10-15T19:00'],temperature_2m:[22],precipitation:[0],precipitation_probability:[30],weather_code:[3]}};
 const fetcher=vi.fn(async(input:RequestInfo|URL)=>Response.json(String(input).includes('defesacivil')?raw:payload));
 await collectScheduledSlot(repo,at,fetcher);repo.close();repo=new MonitorRepository(file,{readonly:true});
 expect(readSavedDashboard(repo,at).forecast.data?.hours).toEqual([{at:'2026-10-15T22:00:00.000Z',temperatureC:22,rainMm:0,rainProbabilityPct:30,code:3}]);expect(fetcher).toHaveBeenCalledTimes(2);repo.close();
});
function provider(stationPayload:unknown=raw){return vi.fn(async(input:RequestInfo|URL)=>String(input).includes('defesacivil')?Response.json(stationPayload):Response.json(weather));}
it('persists station timestamps without an offset as Brasília time',async()=>{
 const repo=new MonitorRepository(path());
 try{
  const payload=structuredClone(raw);
  for(const station of payload.data.tags_data.qualle_meteorologia){
   station.timestamp='2026-10-15T18:20:00.000';
  }
  expect(await collectScheduledSlot(repo,at,provider(payload))).toMatchObject({status:'ok',stations:2});
  expect(readSavedDashboard(repo,at).stations.data?.map(station=>station.reportedAt))
   .toEqual(['2026-10-15T21:20:00.000Z','2026-10-15T21:20:00.000Z']);
 }finally{
  repo.close();
 }
});
it('starts_30_minute_windows_at_05_and_35',()=>{expect(stationCycleStart(new Date('2026-10-15T17:04:59Z')).toISOString()).toBe('2026-10-15T16:35:00.000Z');expect(nextStationRefresh(new Date('2026-10-15T17:05:00Z')).toISOString()).toBe('2026-10-15T17:35:00.000Z');});
it('persists_readings_forecast_zero_and_history_across_reopen',async()=>{const file=path();let repo=new MonitorRepository(file);await collectScheduledSlot(repo,at,provider());repo.close();repo=new MonitorRepository(file,{readonly:true});const data=readSavedDashboard(repo,at);expect(data.stations.data?.map(s=>s.name)).toEqual(['Rua Indaial','Parque Central']);expect(data.stations.data?.[0].rainMm['1']).toBe(0);expect(data.forecast.data?.days).toHaveLength(7);expect(readSavedHistory(repo,24,at).data?.length).toBe(1);repo.close();});
it('48_slots_make_exactly_48_DC_calls_even_after_restart_or_duplicate_invocation',async()=>{const file=path();let repo=new MonitorRepository(file);const fetcher=provider();for(let n=0;n<48;n++){const now=new Date(Date.UTC(2026,9,15,3,5)+n*1800000);await collectScheduledSlot(repo,now,fetcher);await collectScheduledSlot(repo,now,fetcher);if(n===23){repo.close();repo=new MonitorRepository(file);}}expect(fetcher.mock.calls.filter(([u])=>String(u).includes('defesacivil'))).toHaveLength(48);expect(repo.runs()).toHaveLength(48);repo.close();});
it('two_collector_instances_share_the_same_slot_reservation',async()=>{const file=path(),a=new MonitorRepository(file),b=new MonitorRepository(file);const fetcher=provider();await Promise.all([collectScheduledSlot(a,at,fetcher),collectScheduledSlot(b,at,fetcher)]);expect(fetcher.mock.calls.filter(([u])=>String(u).includes('defesacivil'))).toHaveLength(1);a.close();b.close();});
it('does_not_collect_on_startup_outside_the_scheduled_minute_or_catch_up',async()=>{const repo=new MonitorRepository(path());const fetcher=provider();await collectScheduledSlot(repo,new Date('2026-10-15T21:04:59Z'),fetcher);await collectScheduledSlot(repo,new Date('2026-10-15T21:06:00Z'),fetcher);expect(fetcher).not.toHaveBeenCalled();repo.close();});
it('failure_consumes_slot_without_retry_and_preserves_last_good_snapshot',async()=>{const repo=new MonitorRepository(path());await collectScheduledSlot(repo,at,provider());const fail=vi.fn(async()=>{throw Error('offline')});await collectScheduledSlot(repo,new Date(+at+1800000),fail);await collectScheduledSlot(repo,new Date(+at+1800000),fail);expect(fail).toHaveBeenCalledTimes(2); // one DC and one Open-Meteo, no retries
 const result=readSavedDashboard(repo,new Date(+at+1800000));expect(result.stations.data).toHaveLength(2);expect(result.stations.stale).toBe(true);expect(result.stations.fetchedAt).toBe(at.toISOString());repo.close();});
it('partial_source_failure_does_not_erase_other_station',async()=>{const repo=new MonitorRepository(path());await collectScheduledSlot(repo,at,provider());const partial=structuredClone(raw);partial.data.tags_data.qualle_meteorologia=partial.data.tags_data.qualle_meteorologia.filter(s=>s.codigo==='DCSC-00023');await collectScheduledSlot(repo,new Date(+at+1800000),provider(partial));expect(readSavedDashboard(repo,new Date(+at+1800000)).stations.data).toHaveLength(2);repo.close();});
it('visitors_never_fetch_any_source_even_with_missing_or_broken_DB',async()=>{const fetcher=vi.fn(()=>{throw Error('VISITOR MUST NOT FETCH')});vi.stubGlobal('fetch',fetcher);expect(readSavedDashboard(null,at).stations.data).toBeNull();expect(readSavedHistory(null,24,at).data).toBeNull();const repo=new MonitorRepository(path());for(let i=0;i<100;i++){readSavedDashboard(repo,at);readSavedHistory(repo,24,at);}repo.close();expect(readSavedDashboard(repo,at).stations.unavailable).toBe(true);expect(readSavedHistory(repo,72,at).unavailable).toBe(true);expect(fetcher).not.toHaveBeenCalled();});
it('new_slot_deduplicates_identical_measurement_and_readers_cannot_write',async()=>{const file=path();const repo=new MonitorRepository(file);await collectScheduledSlot(repo,at,provider());await collectScheduledSlot(repo,new Date(+at+1800000),provider());expect(readSavedHistory(repo,24,at).data).toHaveLength(1);const ro=new MonitorRepository(file,{readonly:true});expect(()=>ro.claim(at)).toThrow();ro.close();repo.close();});
it('clean_database_bootstraps_once_and_reserves_next_slot',async()=>{const {collectInitialIfClean}=await import('../../lib/collection/collector');const file=path();let repo=new MonitorRepository(file);const fetcher=provider();const now=new Date('2026-10-15T21:20:00Z');await collectInitialIfClean(repo,now,fetcher);expect(fetcher.mock.calls.filter(([u])=>String(u).includes('defesacivil'))).toHaveLength(1);expect(readSavedDashboard(repo,now).stations.data).toHaveLength(2);repo.close();repo=new MonitorRepository(file);await collectInitialIfClean(repo,new Date(+now+60000),fetcher);await collectScheduledSlot(repo,new Date('2026-10-15T21:35:00Z'),fetcher);expect(fetcher.mock.calls.filter(([u])=>String(u).includes('defesacivil'))).toHaveLength(1);repo.close();});
it('failed_bootstrap_is_not_repeated_on_restart_even_without_measurements',async()=>{const {collectInitialIfClean}=await import('../../lib/collection/collector');const repo=new MonitorRepository(path());const fail=vi.fn(async()=>{throw Error('offline')});await collectInitialIfClean(repo,at,fail);await collectInitialIfClean(repo,new Date(+at+60000),fail);expect(fail).toHaveBeenCalledTimes(2);repo.close();});
it('bootstrap_plus_first_full_day_still_never_exceeds_48_DC_calls',async()=>{const {collectInitialIfClean}=await import('../../lib/collection/collector');const repo=new MonitorRepository(path());const fetcher=provider();await collectInitialIfClean(repo,new Date('2026-10-15T00:00:00-03:00'),fetcher);for(let n=0;n<48;n++)await collectScheduledSlot(repo,new Date(Date.UTC(2026,9,15,3,5)+n*1800000),fetcher);expect(fetcher.mock.calls.filter(([u])=>String(u).includes('defesacivil'))).toHaveLength(48);repo.close();});

it('keeps current estimates in the forecast when official temperatures are missing or return',async()=>{
 const file=path();
 const repo=new MonitorRepository(file);
 try{
  const stations=raw.data.tags_data.qualle_meteorologia;
  const withoutTemperatures={data:{tags_data:{qualle_meteorologia:stations.map(station=>({
   ...station,data:{...station.data,temperatura:null,senstermica:null},
  }))}}};
  const forecast={...weather,current_units:{temperature_2m:'°C',apparent_temperature:'°C'},
   current:{time:'2026-10-15T21:30:00Z',weather_code:1,temperature_2m:20,apparent_temperature:18}};
  const next=new Date(+at+1800000);
  let stationPayload:unknown=withoutTemperatures;
  const fetcher=vi.fn(async(input:RequestInfo|URL)=>Response.json(
   String(input).includes('defesacivil')?stationPayload:forecast,
  ));
  await collectScheduledSlot(repo,at,fetcher);
  const first=readSavedDashboard(repo,at);
  expect(first.stations.data?.[1]).toMatchObject({temperatureC:null,feelsLikeC:null});
  expect(first.forecast.data?.current).toMatchObject({temperatureC:20,feelsLikeC:18});
  stationPayload=raw;
  await collectScheduledSlot(repo,next,fetcher);
  const second=readSavedDashboard(repo,next);
  expect(second.stations.data?.[1]).toMatchObject({temperatureC:25,feelsLikeC:27.100000381469727});
  expect(second.forecast.data?.current).toMatchObject({temperatureC:20,feelsLikeC:18});
  expect(fetcher).toHaveBeenCalledTimes(4);

  const db=new DatabaseSync(file,{readOnly:true});
  try{
   const history=db.prepare('SELECT payload FROM station_readings WHERE code = ? ORDER BY collected_at')
    .all('DCSC-00034').map(row=>JSON.parse(String(row.payload)));
   expect(history).toMatchObject([
    {temperatureC:null,feelsLikeC:null},
    {temperatureC:25,feelsLikeC:27.100000381469727},
   ]);
  }finally{
   db.close();
  }
 }finally{
  repo.close();
 }
});

it('collects a station when apparent temperature is its only usable reading',async()=>{
 const repo=new MonitorRepository(path());
 try{
  const station=raw.data.tags_data.qualle_meteorologia[1];
  const payload={data:{tags_data:{qualle_meteorologia:[{...station,data:{senstermica:station.data.senstermica}}]}}};
  await collectScheduledSlot(repo,at,provider(payload));
  expect(readSavedDashboard(repo,at).stations.data?.[0]).toMatchObject({
   code:'DCSC-00034',temperatureC:null,feelsLikeC:27.100000381469727,
  });
 }finally{
  repo.close();
 }
});

import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {WeatherCard} from '../components/monitor/weather-card';
import type {Forecast,SourceResult,StationReading} from '../lib/data/types';

const at='2026-10-15T21:35:00Z';
const station:StationReading={
 code:'DCSC-00034',name:'Parque Central',reportedAt:at,riverM:null,
 rainMm:{'1':null,'24':null,'48':null,'72':null,'168':null},
 temperatureC:null,feelsLikeC:null,humidityPct:null,windKmh:null,
};
const forecast:Forecast={
 fetchedAt:at,days:[],daylight:[],current:{at,code:0,temperatureC:20,feelsLikeC:18},
};
function render(reading:StationReading|undefined, forecastData:Forecast|null=forecast, stale=false){
 const source:SourceResult<StationReading[]>={data:reading?[reading]:null,fetchedAt:reading?at:null,stale:false,unavailable:!reading};
 return renderToStaticMarkup(createElement(WeatherCard,{
  station:reading,source,forecast:{data:forecastData,fetchedAt:forecastData?at:null,stale,unavailable:!forecastData},
 }));
}
const official={...station,temperatureC:0,feelsLikeC:-1};

it('prefers both official measurements including zero',()=>{
 const html=render(official);
 expect(html).toContain('Coletado em');
 expect(html).toContain('0,0<span>°C');
 expect(html).toContain('-1,0 °C');
 expect(html).not.toContain('Open-Meteo');
});

it.each([
 [{...station,temperatureC:0},'0,0<span>°C','18,0 °C'],
 [{...station,feelsLikeC:-1},'20,0<span>°C','-1,0 °C'],
] as const)('falls back only for the missing field', (reading,temperature,feelsLike)=>{
 const html=render(reading);
 expect(html).toContain(temperature);
 expect(html).toContain(feelsLike);
 expect(html).toContain('Defesa Civil e estimativas do Open-Meteo');
 expect(html).toContain('Estimativa do Open-Meteo');
 expect(html).not.toContain('Coletado em');
});

it('identifies two estimates and restores official readings when they return',()=>{
 for(const reading of [station,undefined]){
  const html=render(reading);
  expect(html).toContain('Estimativas do Open-Meteo');
  expect(html).toContain('20,0<span>°C');
  expect(html).toContain('18,0 °C');
 }
 expect(render({...station,humidityPct:80})).toContain('Defesa Civil e estimativas do Open-Meteo');
 expect(render(official)).toContain('Coletado em');
});

it('uses only the available estimate when the provider omits one field',()=>{
 const html=render(station,{...forecast,current:{at,code:0,temperatureC:20}});
 expect(html).toContain('20,0<span>°C');
 expect(html).toContain('Indisponível');
});

it('shows unavailability for missing, stale or legacy forecast data',()=>{
 for(const html of [render(undefined,null),render(station,forecast,true),render(station,{...forecast,current:{at,code:0}})]){
  expect(html).toContain('Dados indisponíveis');
  expect(html.match(/Indisponível/g)).toHaveLength(2);
  expect(html).not.toContain('Open-Meteo');
 }
});

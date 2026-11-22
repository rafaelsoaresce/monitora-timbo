import type {Forecast,SourceResult,StationReading} from '../../lib/data/types';
import {formatNumber,timeLabel} from '../../lib/format';
import {Icon} from './icon';

function resolveTemperature(official:number|null|undefined,estimate:number|null|undefined){
 if(official!=null&&Number.isFinite(official))return {value:official,source:'Defesa Civil'};
 if(estimate!=null&&Number.isFinite(estimate))return {value:estimate,source:'Estimativa do Open-Meteo'};
 return {value:null,source:null};
}

export function WeatherCard({station,source,forecast}:{
 station:StationReading|undefined;
 source:SourceResult<StationReading[]>;
 forecast:SourceResult<Forecast>;
}){
 const current=forecast.stale||forecast.unavailable?null:forecast.data?.current;
 const temperature=resolveTemperature(station?.temperatureC,current?.temperatureC);
 const feelsLike=resolveTemperature(station?.feelsLikeC,current?.feelsLikeC);
 const fields=[temperature,feelsLike];
 const hasEstimate=fields.some(field=>field.source==='Estimativa do Open-Meteo');
 const hasStation=fields.some(field=>field.source==='Defesa Civil')||
  Number.isFinite(station?.humidityPct)||Number.isFinite(station?.windKmh);
 const collectedAt=(station&&source.stationCollectedAt?.[station.code])??source.fetchedAt;
 let attribution='Dados indisponíveis';
 if(hasEstimate){
  attribution=hasStation?'Defesa Civil e estimativas do Open-Meteo':'Estimativas do Open-Meteo';
 }else if(hasStation){
  attribution='Coletado em '+timeLabel(collectedAt,true);
 }

 return (
  <section className="hero-conditions" aria-label="Condições no Parque Central">
   <div className="card-heading">
    <span className="hero-location">Parque Central <span>· Timbó</span></span>
    <span className="hero-collected">{attribution}</span>
   </div>
   <div className="weather-row">
    <div>
     {temperature.value===null
      ? <p className="metric-description">Temperatura · Indisponível</p>
      : <>
       <div className="temperature">{formatNumber(temperature.value,1)}<span>°C</span></div>
       <p className="hero-collected">{temperature.source}</p>
      </>}
     <p className="metric-description">
      Sensação térmica {feelsLike.value===null?'· Indisponível':`de ${formatNumber(feelsLike.value,1)} °C`}
     </p>
     {feelsLike.source&&<p className="hero-collected">{feelsLike.source}</p>}
    </div>
    <div className="weather-details">
     <div><Icon name="drop"/><span>Umidade<strong>{formatNumber(station?.humidityPct,0)}%</strong></span></div>
     <div><Icon name="wind"/><span>Vento médio<strong>{formatNumber(station?.windKmh,1)} km/h</strong></span></div>
    </div>
   </div>
  </section>
 );
}

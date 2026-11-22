# Issue #9 — Estimativas de temperatura e sensação térmica

> Plano de implementação para revisão. As etapas usam caixas de seleção para acompanhar a execução.

**Objetivo.** Exibir temperatura e sensação térmica no cartão do Parque Central, dando prioridade à Defesa Civil em cada campo e identificando as estimativas do Open-Meteo.

**Arquitetura.** Ampliar a consulta agendada e persistir os novos campos no JSON da previsão que o painel já lê do SQLite. Resolver a prioridade das fontes na apresentação, mantendo as medições oficiais em seus próprios registros.

**Tecnologias.** Next.js, TypeScript, SQLite e Vitest.

**Requisitos.** [Issue #9](https://github.com/rafaelsoaresce/monitora-timbo/issues/9)

## Decisões propostas

- Usar as coordenadas de Timbó já configuradas na consulta. O contexto da issue cita duas estações, mas o cartão de condições atuais exibe o Parque Central. A estimativa representa Timbó e será identificada como tal.
- Aplicar o indicador de previsão desatualizada que o painel já recebe para decidir se uma estimativa pode ser exibida. As medições oficiais salvas seguem o fluxo atual de atualidade da Defesa Civil.
- Resolver os campos durante a renderização. Persistir valores já resolvidos exigiria recalcular sua origem a cada coleta e aumentaria o risco de misturar estimativas com medições oficiais.
- Ler o guia aplicável do Next.js em `site/node_modules/next/dist/docs/` antes das alterações, conforme `site/AGENTS.md`.

## 1. Coletar e persistir as condições atuais

Arquivos: `site/lib/data/forecast.ts`, `site/lib/data/types.ts`, `site/tests/data/forecast.test.ts` e `site/tests/collection/persistence.test.ts`.

- [ ] Cobrir a composição do parâmetro `current` com `weather_code,temperature_2m,apparent_temperature` e a normalização independente dos dois valores. Testar zero válido, valor nulo ou ausente, unidade inesperada e horário atual inválido.
- [ ] Adicionar `temperatureC?: number | null` e `feelsLikeC?: number | null` a `CurrentSky`. Usar `finite` e aceitar cada valor somente com sua unidade em °C. Preservar o código meteorológico e o tratamento atual de horário.
- [ ] Exercitar o coletor com uma previsão contendo os dois campos. Verificar que `readSavedDashboard` os devolve a partir do JSON salvo e que a coleta faz uma chamada por fonte. Os campos opcionais permitem ler snapshots anteriores sem migração.

## 2. Resolver cada campo e exibir sua origem

Arquivos: `site/components/monitor/dashboard.tsx`, `site/components/monitor/weather-card.tsx` e `site/tests/weather-card.test.tsx`.

- [ ] Cobrir o cartão com os dois valores oficiais, com apenas temperatura oficial, com apenas sensação térmica oficial, com duas estimativas e com os dois campos indisponíveis. Incluir previsão desatualizada, snapshot anterior à mudança, ausência de estação, zero oficial e retorno de cada valor oficial depois de uma estimativa.
- [ ] Passar `SourceResult<Forecast>` do painel ao cartão e resolver cada campo com a mesma regra. Um número oficial finito tem prioridade. Na sua ausência, usar o campo atual correspondente de uma previsão disponível e atualizada, desde que seja finito. Sem valor utilizável, exibir “Indisponível”.
- [ ] Identificar a origem junto a cada valor de temperatura e sensação térmica com “Defesa Civil” ou “Estimativa do Open-Meteo”. Umidade e vento continuam vinculados à estação.
- [ ] No local de “Coletado em”, mostrar “Estimativas do Open-Meteo” quando os valores exibidos vierem apenas do Open-Meteo. Se houver também algum valor da estação, incluindo umidade ou vento, mostrar “Defesa Civil e estimativas do Open-Meteo”. Quando houver somente dados da estação, manter “Coletado em” com o horário da coleta oficial. Se nenhum valor estiver disponível, mostrar “Dados indisponíveis” nesse local.
- [ ] Verificar o texto do cabeçalho em cada combinação de fontes, incluindo o caso em que os dois campos de temperatura vêm do Open-Meteo e a umidade ainda vem da Defesa Civil.

## 3. Proteger o histórico e verificar a atualização

Arquivos: `site/lib/collection/collector.ts`, `site/tests/collection/persistence.test.ts` e os arquivos das etapas anteriores, conforme necessário.

- [ ] Cobrir uma leitura com horário válido cuja única métrica aproveitável seja a sensação térmica. Incluir `feelsLikeC` no filtro de leituras aceitas do coletor, para que esse valor oficial também tenha prioridade quando voltar.
- [ ] Simular duas coletas consecutivas, primeiro com campos oficiais nulos e depois com medições válidas. Confirmar o retorno à Defesa Civil e verificar que as temperaturas estimadas ficaram apenas em `weather_snapshots` e que os registros de estação preservaram os campos recebidos.
- [ ] Em `site/`, executar `npm test`, `npm run typecheck`, `npm run lint` e `npm run build` com Node 24 ou superior. Conferir o cartão em largura móvel e desktop com fontes mistas e sem valores. Verificar que a atualização do painel usa o caminho existente de leitura do SQLite.

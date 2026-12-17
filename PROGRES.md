# PROGRES — Land Intelligence Kosovo

**Data:** 05.11.2026  
**Teknologjitë:** React Native, Expo, TypeScript, Supabase/PostgreSQL  
**Ekipi:** Devlete Hasani dhe Erza Osmani

## 1. Misionet e realizuara

### M0 — AGENTS.md

- Është përgatitur skedari `AGENTS.md`, bazuar në dokumentacionin e projektit (`EKIPI.md`, `BISEDAT.md`, `HARTA.md`).
- Dokumenti përshkruan idenë e aplikacionit, përdoruesit, funksionalitetet dhe udhëzimet për zhvillim.

**Statusi: I përgatitur.**

### M1 — Leximi i të dhënave nga Supabase

- Aplikacioni lexon kërkesat ekzistuese nga tabela `public.investment_requests`.
- Kërkesat shfaqen në seksionin **Investment requests**.
- Janë implementuar gjendjet `loading`, `empty`, `error` dhe `retry`.
- Leximi dhe shfaqja e kërkesave janë testuar në telefon fizik Android përmes Expo Go.

**Statusi: Përfunduar dhe verifikuar.**

### M2 — Ruajtja e të dhënave në Supabase

- Formulari mundëson zgjedhjen e llojit të investimit, lokacionit dhe buxhetit.
- Është implementuar validimi i të dhënave.
- Kërkesa ruhet në Supabase përmes kolonave `investment_type`, `location` dhe `budget_eur`.
- Pas ruajtjes, shfaqet mesazhi i suksesit dhe rifreskohet lista e kërkesave.
- Ruajtja është testuar në telefon fizik dhe është konfirmuar në Supabase Table Editor.

**Shembull i verifikuar:**
- Investment type: Residential
- Location: Mitrovica
- Budget: €50,000

**Statusi: Përfunduar dhe verifikuar.**

### M3 — Kërkimi i parcelave nga Supabase

- Ekrani kryesor përdor tabelën `public.parcels` për të marrë rezultatet e kërkimit.
- Parcelat nuk lexohen më nga një listë lokale hardcoded gjatë ekzekutimit.
- Kërkimi përdor filtrat:
  - Komuna (`location`)
  - Sipërfaqja minimale (`area_m2`)
  - Buxheti maksimal (`price_eur`)
  - Të dhënat demonstrative (`is_demo = true`)
- Janë implementuar gjendjet `loading`, `empty`, `error` dhe `retry`.
- Rezultatet identifikohen si `DEMO DATA`.
- Në këtë fazë, `suitability_score` paraqitej si vlerë ilustruese. Integrimi i vlerësimit determinist dhe i shpjegimeve me AI përshkruhet më poshtë.

**Testimi në telefon fizik Android:**

| Testi | Kriteret | Rezultati |
|---|---|---|
| 1 | Mitrovica, 500 m², €50,000 | 2 parcela |
| 2 | Mitrovica, 1,000 m², €50,000 | 1 parcelë |
| 3 | Peja, 2,000 m², €50,000 | 0 parcela |

Të tre skenarët dhanë rezultatet e pritshme. U verifikua edhe shfaqja e mesazhit kur nuk gjenden parcela që përputhen me kriteret.

**Statusi: Implementuar dhe verifikuar funksionalisht me të dhëna sintetike të ruajtura në Supabase.**

### J6 — Kufizimi i privilegjeve në databazë

Migrimi u provua me sukses brenda një transaksioni që përfundoi me `ROLLBACK`. Më pas u aplikua përfundimisht në databazën e projektit në Supabase (PostgreSQL **17.11**).

Numri i privilegjeve efektive në nivel tabele për rolet `anon` dhe `authenticated` u ul nga **32 në 5**. Të **32 nga 32** kontrollet e privilegjeve efektive përputheshin me konfigurimin e pritur. Të katër politikat ekzistuese RLS mbetën të pandryshuara.

| Tabela | `anon` | `authenticated` |
|---|---|---|
| `investment_requests` | Asnjë privilegj | `SELECT`, `INSERT`, `UPDATE` |
| `parcels` | `SELECT` | `SELECT` |

Skedarët e referencës janë [migrimi i privilegjeve](supabase/migrations/20261128000000_restrict_land_table_privileges.sql) dhe [kontrollet SQL vetëm për lexim](supabase/verify_land_table_privileges.sql).

#### Testet e autorizimit në SQL

Kaluan **9 nga 9** teste.

1. Qasja anonime te kërkesat për investim u refuzua.
2. Qasja anonime te parcelat demo u lejua dhe u shfaqën 5 parcela demo.
3. Përditësimi i një parcele nga roli anonim u refuzua.
4. Përditësimi i një parcele nga roli i autentikuar u refuzua.
5. Përdoruesi A pa 5 kërkesa të veta dhe 0 kërkesa të paautorizuara.
6. Përdoruesi B pa 1 kërkesë të vetën dhe 0 kërkesa të paautorizuara.
7. Përpjekja për të përditësuar kërkesën e një përdoruesi tjetër preku 0 rreshta.
8. RLS refuzoi transferimin e paautorizuar të pronësisë së një kërkese.
9. RLS refuzoi krijimin e një kërkese në emër të një përdoruesi tjetër.

#### Testimi i regresionit në Android

Kaluan **10 nga 10** kontrolle në telefon fizik Android. Ato mbuluan autentikimin, kërkimin e parcelave, krijimin e kërkesave, historikun e kërkesave, daljen nga llogaria, izolimin ndërmjet përdoruesve dhe ruajtjen e sesionit.

#### Kufizimet e verifikimit

- Gjashtë kërkesa ekzistuese kanë `pronari_id` me vlerë `NULL`. Origjina e tyre mbetet e paverifikuar. Këto kërkesa duhen ruajtur pa ndërhyrje.
- Testet SQL simuluan rolet e databazës dhe pretendimet e identitetit në JWT. Kërkesat reale HTTP ishin jashtë fushës së këtyre testeve.
- Dukshmëria e parcelave jo-demo mbetet e paverifikuar me një rekord të njohur jo-demo.
- Verifikimi mbuloi ndryshimin e privilegjeve dhe sjelljet e mësipërme. Një audit i plotë i sigurisë mbetet jashtë kësaj faze.

### Skema e vlerësimit dhe të dhënat sintetike

[Migrimi i skemës](supabase/migrations/20261128150000_add_parcel_scoring_attributes.sql) shtoi 18 atribute që lidhen me vlerësimin në `public.parcels` dhe kufizime për validimin e fushave të reja. Kolona ekzistuese `suitability_score` tani lejon `NULL`, ndërsa në `public.investment_requests` u shtua kolona `min_area_m2`, e cila gjithashtu lejon `NULL`. Kufizimi për llojin e investimit pranon kategorinë `Industrial` dhe ruan përkohësisht `Business` për përputhshmëri me versionet ekzistuese. Të dyja elementet e përkohshme u hoqën më 17.12.2026 (shih seksionin për pastrimin e skemës).

[Migrimi i të dhënave](supabase/migrations/20261128150100_seed_demo_parcels_for_scoring.sql) plotësoi atributet e 5 parcelave sintetike ekzistuese dhe shtoi 16 parcela të reja sintetike.

| Kontrolli | Rezultati |
| --- | --- |
| Prova e migrimeve brenda transaksionit me `ROLLBACK` | Kaloi |
| Testet e kufizimeve | Kaluan 16 nga 16 |
| Aplikimi përfundimtar përmes Supabase SQL Editor | Kaloi |
| Numri dhe shpërndarja e parcelave | 21 parcela sintetike. Mitrovicë 8, Prishtinë 7, Pejë 6. |
| Numri i kolonave | 26 në `parcels` dhe 7 në `investment_requests` |
| Pikët ekzistuese | 16 parcela me `suitability_score` me vlerë `NULL` |
| Kërkesat ekzistuese për investim | U ruajtën të 16 kërkesat sipas numrit dhe kategorisë |
| Privilegjet efektive në nivel tabele | Kaluan 32 nga 32 kontrolle, me 5 privilegje të lejuara dhe 27 të mohuara |
| Lejet e shprehura në nivel kolone (ACL) | 0 |
| RLS | Mbeti aktiv në të dyja tabelat dhe u ruajtën të katër politikat ekzistuese |
| Testimi i regresionit në telefon fizik Android përmes Expo Go | Kaluan 10 nga 10 kontrolle, të konfirmuara nga zhvilluesi |

Migrimet u aplikuan manualisht përmes Supabase SQL Editor. Rezultatet e dokumentuara vlejnë për këtë mënyrë aplikimi dhe nuk konfirmojnë historikun e migrimeve në Supabase CLI. Verifikimi mbuloi migrimet dhe kontrollet e regresionit të listuara më sipër. Një audit i plotë i sigurisë ishte jashtë fushës së këtij verifikimi.

### M3 — Analiza e parcelave me AI

**Data e implementimit dhe e verifikimit:** 02.12.2026

**Statusi:** Implementuar dhe verifikuar sipas rezultateve më poshtë.

- Aplikacioni ruan një kopje të pandryshueshme të kritereve në momentin e dorëzimit të kërkimit. Ruajtja e kërkesës, filtrimi, renditja, etiketat e rezultateve, riprovimi i kërkimit dhe analiza me AI përdorin të njëjtat kritere. Ndryshimet në formular pas dorëzimit nuk prekin rezultatet ekzistuese.
- Butoni **Generate AI Analysis** thërret funksionin Supabase Edge `parcel-analysis`. Trupi JSON përmban vetëm `parcelId` dhe kriteret e dorëzuara, ndërsa tokeni i sesionit dërgohet në kokën e autorizimit. Funksioni autentikon përdoruesin, lexon parcelën sintetike sipas politikave RLS dhe rillogarit pikët dhe pranueshmërinë me modelin e përbashkët determinist. Gemini shpjegon rezultatin pa ndryshuar pikët ose vendimin për pranueshmërinë.
- Funksioni thërret modelin `gemini-3.1-flash-lite` nga serveri dhe lexon çelësin `GEMINI_API_KEY` nga sekretet e Supabase Edge Function. Konteksti që i dërgohet modelit përfshin buxhetin dhe sipërfaqen minimale. Identifikuesit e përdoruesit, tokenët e autentikimit dhe adresat e emailit përjashtohen nga ky kontekst.
- Funksioni validon gjatë ekzekutimit si kërkesën, ashtu edhe strukturën JSON të përgjigjes nga Gemini dhe shton shënimin për përdorim informues. Aplikacioni kontrollon përmbledhjen, përparësitë, shqetësimet, hapat e verifikimit dhe shënimin para shfaqjes ose ruajtjes në memorie.
- Gjenerimi nis vetëm me veprim të përdoruesit. Ndërfaqja shfaq ngarkimin, suksesin dhe gabimet, me riprovim manual për dështimet e rikuperueshme. Kontrolli i identitetit të çdo kërkese pengon dërgimet e dyfishta dhe hedh poshtë përgjigjet e vjetruara. Mbyllja e analizës, zgjedhja e një parcele tjetër, nisja e një kërkimi të vlefshëm ose largimi nga pamja e autentikuar anulon kërkesën në klient.
- Vetëm shpjegimet e suksesshme dhe të validuara ruhen përkohësisht në memorie sipas kontekstit të autentikuar, identifikuesit të kërkimit dhe parcelës. Rihapja e parcelës shfaq shpjegimin e ruajtur menjëherë. Shpjegimet e ruajtura mbeten të disponueshme gjatë ndryshimeve në formular dhe rifreskimit të tokenit. Një kërkim i ri i vlefshëm, dalja nga llogaria, ndërrimi i llogarisë ose çmontimi i komponentit të autentikuar i fshin ato.
- Formulari kontrollon lokacionin dhe pranon vetëm numra të plotë pozitivë brenda intervalit të sigurt për sipërfaqen dhe buxhetin. Suksesi i ruajtjes shfaqet me ngjyrë të gjelbër. Gabimet e validimit ose të veprimeve shfaqen me të kuqe. Mesazhet për ruajtjen, kërkimin, historikun dhe daljen nga llogaria dallojnë dështimet e njohura të rrjetit pa zbuluar hollësi teknike.

#### Verifikimi i M3

| Kontrolli | Rezultati i konfirmuar |
| --- | --- |
| Testet e automatizuara të backend-it | Kaluan 19 nga 19 |
| Regresioni në backend-in aktiv pas përmirësimit të udhëzimeve për modelin | Kaluan 4 nga 4 |
| Regresioni i kërkimit në Android | Kaluan 12 nga 12 |
| Testimi i AI në Android | Kaluan 13 nga 14. Kufizimi i frekuencës së kërkesave mbetet i pakonfirmuar në mënyrë të pavarur në Android. |
| Regresioni përfundimtar në Android pas përmirësimeve të ndërfaqes dhe memories së përkohshme | Kaluan 12 nga 12 |
| Kontrolli i tipeve në TypeScript dhe `git diff --check` | Kaluan |
| Verifikimi i panelit të Supabase më 02.12.2026 (që nga deployment-i i fundit) | Raportoi 11 thirrje dhe zero gabime |

Të dhënat e panelit të Supabase përfaqësojnë një mostër të kufizuar vëzhgimi. Ato nuk mjaftojnë për të vlerësuar besueshmërinë e përgjithshme në prodhim.

### Testet, matja e përdorimit dhe pastrimi i skemës (03.12 – 17.12.2026)

- **Testet automatike.** U shtuan 37 teste me Jest (`jest-expo`) për logjikën e vlerësimit: formulat e faktorëve, 4 shembujt e zgjidhur të `KRITERET.md`, pranueshmëria, renditja dhe krahasimi. Ekzekutohen me `npm test`. Rezultati: **37/37 kaluan**.
- **Matja e përdorimit.** U krijua tabela `public.usage_events` ([migrimi](supabase/migrations/20261217120000_create_usage_events.sql)). Aplikacioni regjistron `search`, `analysis_view`, `ai_explanation` dhe `comparison` përmes `src/lib/usage.ts`. RLS lejon përdoruesin vetëm të shtojë ngjarjet e veta; leximi, ndryshimi dhe fshirja nuk lejohen përmes API-së. Ruhen vetëm lloji i veprimit, lloji i investimit, komuna dhe ID-ja e parcelës. Statistikat llogariten me query-t e `supabase/usage_metrics.sql`.
- **Pastrimi i skemës.** [Migrimi](supabase/migrations/20261217150000_remove_legacy_scoring_fields.sql) hoqi kolonën e vjetër `parcels.suitability_score` dhe vlerën `Business` për kërkesat e reja. Kërkesat ekzistuese me vlera të vjetra u ruajtën.

| Kontrolli (17.12.2026) | Rezultati |
|---|---|
| Testet Jest | 37/37 kaluan |
| Testet e sigurisë për `usage_events` (kopje lokale e PostgreSQL) | 12/12 kaluan |
| Testet e migrimit të pastrimit (kopje lokale) dhe prova me `ROLLBACK` në Supabase | Kaluan; `parcels` ka 25 kolona |
| Regjistrimi i ngjarjeve nga telefoni fizik | U regjistruan të katër llojet |

- **Harta e parcelave (Ekrani 2 i HARTA.md).** Butoni *Show map* shfaq rezultatet me `react-native-maps`: e gjelbër = e pranueshme, portokalli = kërkon verifikim, e kuqe = nuk përputhet. Prekja e etiketës së pin-it hap analizën e parcelës. [Migrimi](supabase/migrations/20261217180000_add_parcel_coordinates.sql) shtoi `latitude` dhe `longitude`; koordinatat janë sintetike dhe secila parcelë ndodhet në largësinë `distance_center_km` nga qendra e komunës. Parcela pa të dhëna për largësinë nuk ka koordinata dhe nuk vendoset në hartë. Për APK-në në Android nevojitet çelës i Google Maps.

## 2. Kontributi i AI Agent

Për implementimin është përdorur **Codex** si AI coding assistant.

Agjenti ka ndihmuar në:
- Integrimin e operacioneve `SELECT` dhe `INSERT` me Supabase.
- Implementimin e filtrimit të parcelave.
- Implementimin e gjendjeve të ndërfaqes dhe trajtimit të gabimeve.
- Validimin e formularit dhe rifreskimin e të dhënave.
- Integrimin e Edge Function dhe të gjenerimit manual të shpjegimeve me Gemini, trajtimin e kërkesave të njëkohshme dhe ruajtjen e shpjegimeve në memorie.
- Përgatitjen dhe ekzekutimin e kontrolleve të automatizuara dhe të simuluara.
- Përditësimin e dokumentacionit teknik.

Përveç Codex, është përdorur edhe **Claude** si asistent për modelin e vlerësimit (`KRITERET.md`), logjikën e vlerësimit dhe testet e saj, ekranet e analizës dhe të krahasimit, matjen e përdorimit dhe pastrimin e skemës. Ekipi i ka rishikuar dhe testuar të gjitha ndryshimet.

Implementimi është kontrolluar përmes kontrollit të tipeve në TypeScript, testeve automatike dhe testimit manual në telefon fizik. Ky deklarim akademik dokumenton përdorimin e Codex dhe Claude gjatë zhvillimit. Aplikacioni përdor Gemini gjatë ekzekutimit për të shpjeguar rezultatet e modelit determinist.

## 3. Verifikimi dhe testimi

- `npm.cmd run typecheck` — përfunduar me sukses.
- Hapja e aplikacionit në Android përmes Expo Go — me sukses.
- Leximi i kërkesave nga Supabase — verifikuar.
- Ruajtja e kërkesave në Supabase — verifikuar.
- Konfirmimi i rekordit të ruajtur në Supabase Table Editor — verifikuar.
- Filtrimi i parcelave sipas lokacionit, sipërfaqes dhe buxhetit — verifikuar në tre skenarë.
- Shfaqja e gjendjes bosh për kërkimin e parcelave — verifikuar.
- `npm test` (37 teste për logjikën e vlerësimit) — të gjitha kaluan.

**Testime të pakonfirmuara në fazat e mëparshme:** buxheti i pavlefshëm, gabimet e rrjetit, funksionaliteti `retry`, sjellja e tastierës dhe testimi në iOS. Rezultatet e konfirmuara për M3 janë në tabelën e verifikimit të mësipërm.

## 4. Kufizimet aktuale

- Të dhënat dhe atributet e parcelave janë sintetike. Pikët e përshtatshmërisë dhe klasifikimi i pranueshmërisë bazohen në një model heuristik.
- Shpjegimet me AI janë informuese dhe nuk përbëjnë këshillë profesionale për prona. Validimi i strukturës së përgjigjes nuk garanton saktësinë faktike të çdo pohimi.
- Kufizimi i frekuencës së kërkesave zbatohet veçmas në secilën instancë të funksionit Edge. Anulimi në klient nuk garanton ndërprerjen e përpunimit në server.
- Shpjegimet ruhen vetëm në memorie dhe humbasin kur çmontohet komponenti i autentikuar.

## 5. Hapat e ardhshëm

1. Navigimi dhe ekrani i detajeve të parcelës.
2. Aftësia e telefonit: lokacioni ("parcelat afër meje"), me sjellje të mirë kur leja refuzohet.
3. Dëshmia e përdorimit real: statistikat e përdorimit, bisedat me klientë dhe letra e interesit.
4. APK-ja, teksti i privatësisë dhe faqja e produktit.
5. Më vonë: integrimi i të dhënave të dokumentuara dhe të verifikueshme për parcelat.

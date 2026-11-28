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
- `suitability_score` paraqitet vetëm si vlerë ilustrative, jo si vlerësim i verifikuar investimi.
- Nuk është implementuar ende AI scoring.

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

[Migrimi i skemës](supabase/migrations/20261128150000_add_parcel_scoring_attributes.sql) shtoi 18 atribute që lidhen me vlerësimin në `public.parcels` dhe kufizime për validimin e fushave të reja. Kolona ekzistuese `suitability_score` tani lejon `NULL`, ndërsa në `public.investment_requests` u shtua kolona `min_area_m2`, e cila gjithashtu lejon `NULL`. Kufizimi për llojin e investimit pranon kategorinë `Industrial` dhe ruan përkohësisht `Business` për përputhshmëri me versionet ekzistuese.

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

## 2. Kontributi i AI Agent

Për implementimin është përdorur **Codex** si AI coding assistant.

Agjenti ka ndihmuar në:
- Integrimin e operacioneve `SELECT` dhe `INSERT` me Supabase.
- Implementimin e filtrimit të parcelave.
- Implementimin e gjendjeve të ndërfaqes dhe trajtimit të gabimeve.
- Validimin e formularit dhe rifreskimin e të dhënave.
- Përditësimin e dokumentacionit teknik.

Implementimi është kontrolluar përmes TypeScript type checking dhe testimit manual në telefon fizik.

## 3. Verifikimi dhe testimi

- `npm.cmd run typecheck` — përfunduar me sukses.
- Hapja e aplikacionit në Android përmes Expo Go — me sukses.
- Leximi i kërkesave nga Supabase — verifikuar.
- Ruajtja e kërkesave në Supabase — verifikuar.
- Konfirmimi i rekordit të ruajtur në Supabase Table Editor — verifikuar.
- Filtrimi i parcelave sipas lokacionit, sipërfaqes dhe buxhetit — verifikuar në tre skenarë.
- Shfaqja e gjendjes bosh për kërkimin e parcelave — verifikuar.

**Testime ende të pakonfirmuara:** buxheti i pavlefshëm, gabimet e rrjetit, funksionaliteti `retry`, sjellja e tastierës dhe testimi në iOS.

## 4. Kufizimet aktuale

- Aplikacioni e përdor sipërfaqen minimale për filtrim. Ruajtja e saj në `investment_requests.min_area_m2` mbetet për t'u integruar.
- Të gjitha të dhënat dhe atributet e vlerësimit të parcelave janë sintetike.
- Llogaritja dinamike e pikëve dhe klasifikimi i pranueshmërisë ende nuk janë integruar. Vlerat ekzistuese të `suitability_score` janë ilustruese. Parcelat e reja me vlerë `NULL` mund të shfaqin etiketën **DEMO SCORE** pa pikë.
- Kategoria `Industrial` pranohet nga databaza. Ndërfaqja aktuale ende ofron `Business` dhe nuk ofron `Industrial`.

## 5. Hapat e ardhshëm

1. Përmirësimi i modelit të të dhënave për MVP.
2. Integrimi i të dhënave të dokumentuara dhe të verifikueshme për parcelat.

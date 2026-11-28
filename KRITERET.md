# KRITERET – Land Intelligence Kosovo
 
> **Versioni:** 1.0 · 28.11.2026
> **Statusi:** Version përfundimtar për miratim nga ekipi (Devlete Hasani, Erza Osmani)
>
> Ky dokument është **pika referuese** për vlerësimin e parcelave.
> Kodi (`src/lib/scoring.ts`), databaza (`parcels`), ekrani i Analizës, ekrani i
> Krahasimit dhe funksioni me AI duhet të ndjekin këtë dokument.
> Pragjet dhe peshat janë **orientuese** dhe ndryshohen vetëm me marrëveshje të ekipit (seksioni 15).
 
---
 
## 1. Qëllimi
 
Aplikacioni vlerëson sa mirë përputhet një parcelë me kërkesën e përdoruesit për një
lloj të caktuar investimi. Vlerësimi ka katër hapa:
 
| Hapi | Pyetja | Rezultati |
|---|---|---|
| 1. **Filtrat** | A i plotëson parcela kërkesat bazë? | Parcela shfaqet ose jo |
| 2. **Pranueshmëria** (Eligibility) | A lejohet ky investim në këtë parcelë? | ✅ E pranueshme · ⚠️ Kërkon verifikim · ⛔ E papranueshme |
| 3. **Suitability Score** | Sa e përshtatshme është, nga 0 deri në 100? | Pikët dhe faktorët |
| 4. **Mbulimi i të dhënave** | Sa i besueshëm është rezultati? | Përqindja e peshës së mbuluar nga të dhënat |
 
Rezultati është **orientues**. Nuk zëvendëson verifikimin ligjor, kadastral, urbanistik
ose profesional. Gjatë MVP-së, të gjitha parcelat janë **sintetike**.
 
Përdoruesi jep vetëm qëllimin e tij: llojin e investimit, komunën, buxhetin maksimal dhe
sipërfaqen minimale. Të gjitha karakteristikat e tjera i përkasin parcelës dhe ruhen në
databazë; përdoruesi nuk i plotëson.
 
## 2. Llojet e investimit
 
| Vlera në kod | Emërtimi | Përfshin | Çfarë i duhet më shumë |
|---|---|---|---|
| `Residential` | Banim | Shtëpi familjare, objekt banesor | Infrastrukturë, qetësi, shërbime afër |
| `Commercial` | Komercial | Dyqan, zyre, shërbime, qendër tregtare | Qasje e mirë, dukshmëri, afërsi me qendrën |
| `Industrial` | Industrial / Logjistikë | Depo, prodhim, punëtori, logjistikë | Sipërfaqe, rrugë për kamionë, rrymë |
 
`Industrial` zëvendëson vlerën e mëparshme `Business`. Kërkesat ekzistuese me `Business`
në tabelën `investment_requests` duhet të trajtohen gjatë implementimit. Ky ndryshim
duhet shënuar edhe në `HARTA.md`.
 
## 3. Filtrat
 
Parcela shfaqet vetëm nëse plotëson të gjitha këto:
 
| Filtri | Kushti |
|---|---|
| Komuna | `location` = komuna e zgjedhur |
| Buxheti | `price_eur` ≤ buxheti maksimal |
| Sipërfaqja | `area_m2` ≥ sipërfaqja minimale |
| Të dhënat demo | `is_demo = true` (vetëm gjatë MVP-së) |
 
## 4. Pranueshmëria (Eligibility Status)
 
Pranueshmëria vlerësohet **para** pikëve dhe **nuk varet** prej tyre. Kështu një parcelë
ku investimi nuk lejohet nuk rekomandohet kurrë, sado të larta të jenë pikët e saj.
 
### 4.1 Pengesat kritike → ⛔ E papranueshme
 
| Pengesa | Kushti |
|---|---|
| Destinimi i papajtueshëm | `zoning` nuk lejon llojin e investimit (tabela 4.2) |
| Pa qasje në rrugë | `road_access = pa_qasje` |
 
### 4.2 Përputhshmëria e destinimit
 
| `zoning` | Residential | Commercial | Industrial |
|---|---|---|---|
| `banesore` | ✅ | ⛔ | ⛔ |
| `komerciale` | ⛔ | ✅ | ⛔ |
| `e_perzier` (banim + komercial) | ✅ | ✅ | ⛔ |
| `industriale` | ⛔ | ⛔ | ✅ |
| `bujqesore` | ⛔ | ⛔ | ⛔ |
| `null` (i panjohur) | ⚠️ | ⚠️ | ⚠️ |
 
### 4.3 Paralajmërimet → ⚠️ Kërkon verifikim
 
Nëse nuk ka pengesë kritike, por ka së paku një nga këto:
 
| Paralajmërimi | Kushti | Mesazhi |
|---|---|---|
| Destinimi i panjohur | `zoning = null` | "Destinimi i tokës duhet verifikuar në komunë." |
| Rrugë private | `road_ownership = private` | "E drejta ligjore e kalimit duhet verifikuar." |
| Qasja e panjohur | `road_access = null` | "Qasja në rrugë duhet verifikuar." |
| Pronësia në procedurë | `ownership_status = ne_procedure` | "Pronësia është në procedurë – verifikoni në kadastër." |
| Barrë juridike | `has_legal_encumbrance = true` | "Parcela ka barrë juridike (hipotekë, kontest ose kufizim)." |
| Rrezik i lartë përmbytjeje | `flood_risk = i_larte` | "Zonë me rrezik të lartë përmbytjeje." |
| Rrezik i lartë mjedisor | `environmental_risk = i_larte` | "Afër burimeve të ndotjes – kërkon vlerësim mjedisor." |
| Të dhëna të pamjaftueshme | Mbulimi < 70% (seksioni 8) | "Të dhëna të pamjaftueshme për vlerësim të besueshëm." |
 
### 4.4 Përndryshe → ✅ E pranueshme
 
### 4.5 Renditja dhe shfaqja
 
1. Parcelat ✅ **E pranueshme**, të renditura sipas Suitability Score (nga më e larta).
2. Parcelat ⚠️ **Kërkon verifikim**, të renditura sipas Suitability Score, me paralajmërimet.
3. Parcelat ⛔ **E papranueshme** nuk rekomandohen. Shfaqen veçmas, nën titullin
   *"Nuk përputhen me qëllimin tuaj"*, me arsyen dhe **pa pikë** në listë.
## 5. Faktorët e vlerësimit
 
| # | Faktori | Fushat në databazë | Pse e kemi |
|---|---|---|---|
| F1 | Çmimi ndaj buxhetit | `price_eur` | Buxheti është kriteri i parë i çdo blerësi (BISEDAT 1, 2) |
| F2 | Sipërfaqja ndaj minimumit | `area_m2` | Hapësira shtesë jep fleksibilitet (BISEDAT 3) |
| F3 | Qasja dhe lloji i rrugës | `road_access`, `road_ownership` | Arsyeja kryesore e refuzimit të parcelës (BISEDAT 1) |
| F4 | Infrastruktura | `has_water`, `has_electricity`, `has_sewage` | Ndikon direkt në mundësinë e ndërtimit (BISEDAT 1) |
| F5 | Indeksi i ndërtimit | `building_coefficient` | Tregon sa lejohet të ndërtohet (BISEDAT 1, 2) |
| F6 | Afërsia me shërbimet | `distance_center_km`, `distance_essential_services_km`, `distance_public_transport_km` | E rëndësishme për banim dhe tregti (BISEDAT 2, 3) |
| F7 | Pjerrësia e terrenit | `slope_percentage` | Pjerrësia e madhe rrit kostot e nivelizimit dhe ndërtimit |
| F8 | Qetësia dhe komoditeti | `noise_level` | Zhurma dhe trafiku ulin cilësinë e jetesës |
 
Përputhshmëria e destinimit (`zoning`) nuk është faktor pikësh: ajo vendos pranueshmërinë
(seksioni 4).
 
## 6. Pikëzimi i faktorëve (0–100)
 
Faktorët numerikë përdorin **interpolim linear** mes pikave të referencës, që një ndryshim
i vogël i vlerës të mos shkaktojë kërcim të madh në pikë.
 
### F1 – Çmimi ndaj buxhetit
 
    r = price_eur / buxheti                       (0 < r ≤ 1, sipas filtrit)
    F1 = 100                                      nëse r ≤ 0.70
    F1 = 100 − (r − 0.70) / 0.30 × 40             nëse r > 0.70     (r = 1.00 → 60)
 
### F2 – Sipërfaqja ndaj minimumit
 
    a = area_m2 / sipërfaqja_minimale             (a ≥ 1, sipas filtrit)
    F2 = 100                                      nëse a ≥ 1.50
    F2 = 60 + (a − 1.00) / 0.50 × 40              nëse a < 1.50     (a = 1.00 → 60)
 
### F3 – Qasja dhe lloji i rrugës
 
    F3 = pikët e sipërfaqes × koeficienti i pronësisë
 
| `road_access` | Pikët | | `road_ownership` | Koeficienti |
|---|---|---|---|---|
| `asfalt` | 100 | | `publike` | 1.0 |
| `makadam` | 60 | | `private` | 0.8 (+ paralajmërim, seksioni 4.3) |
| `pa_qasje` | pengesë kritike (seksioni 4.1) | | | |
 
Rezultatet: asfalt/publike 100 · asfalt/private 80 · makadam/publike 60 · makadam/private 48.
Nëse `road_access` ose `road_ownership` mungon, F3 është i padisponueshëm.
 
### F4 – Infrastruktura
 
Çdo shërbim i disponueshëm merr 100, çdo shërbim që mungon merr 0. Shërbimet kanë
nën-pesha sipas llojit të investimit:
 
| Shërbimi | Residential | Commercial | Industrial |
|---|---|---|---|
| Uji (`has_water`) | 0.40 | 0.30 | 0.30 |
| Rryma (`has_electricity`) | 0.30 | 0.40 | 0.50 |
| Kanalizimi (`has_sewage`) | 0.30 | 0.30 | 0.20 |
 
    F4 = Σ (nën-pesha × pikët) / Σ nën-peshat e shërbimeve të njohura
 
Nëse një shërbim është `null` (i panjohur), llogaritet me shërbimet e njohura dhe shërbimi
shfaqet "Për verifikim". Mungesa ul **mbulimin e të dhënave** (seksioni 8).
Nëse të tre janë `null`, F4 është i padisponueshëm.
 
### F5 – Indeksi i ndërtimit
 
    F5 = 40                                       nëse c ≤ c_min
    F5 = 40 + (c − c_min) / (c_max − c_min) × 60  nëse c_min < c < c_max
    F5 = 100                                      nëse c ≥ c_max
 
| | Residential | Commercial | Industrial |
|---|---|---|---|
| `c_min` | 0.2 | 0.4 | 0.3 |
| `c_max` | 0.6 | 1.2 | 0.8 |
 
Pragjet janë orientuese dhe duhen rishikuar sipas rregulloreve urbanistike të komunave.
 
### F6 – Afërsia me shërbimet
 
Çdo largësi pikëzohet në mënyrë lineare: 100 deri në largësinë e mirë, 10 nga largësia e
dobët e tutje.
 
    pikët = 100                                   nëse d ≤ d_mirë
    pikët = 100 − (d − d_mirë) / (d_dobët − d_mirë) × 90
    pikët = 10                                    nëse d ≥ d_dobët
 
| Nën-faktori | `d_mirë` | `d_dobët` | Residential | Commercial | Industrial |
|---|---|---|---|---|---|
| Qendra (`distance_center_km`) | 2 km | 12 km | 0.30 | 0.60 | 0.50 |
| Institucionet (`distance_essential_services_km`) | 1 km | 7 km | 0.40 | 0.10 | 0.10 |
| Transporti publik (`distance_public_transport_km`) | 0.5 km | 3.5 km | 0.30 | 0.30 | 0.40 |
 
Institucionet përfshijnë shkolla, ambulanca, spitale dhe institucione publike.
 
    F6 = Σ (nën-pesha × pikët) / Σ nën-peshat e largësive të njohura
 
Largësitë që mungojnë shfaqen "Për verifikim" dhe ulin mbulimin.
Nëse mungojnë të treja, F6 është i padisponueshëm.
 
### F7 – Pjerrësia e terrenit
 
    F7 = 100                                      nëse s ≤ 5%
    F7 = 100 − (s − 5) / 20 × 90                  nëse 5% < s < 25%
    F7 = 10                                       nëse s ≥ 25%
 
### F8 – Qetësia dhe komoditeti
 
| `noise_level` | Përshkrimi | Pikët |
|---|---|---|
| `e_qete` | Larg rrugëve të ngarkuara dhe zhurmës | 100 |
| `mesatare` | Pak zhurmë ose trafik | 60 |
| `e_zhurmshme` | Afër rrugës kryesore, industrisë ose burimeve të zhurmës | 20 |
 
Rreziku mjedisor (ndotja e tokës dhe e ujit) **nuk** është pjesë e F8. Ai trajtohet si
paralajmërim për të gjitha llojet e investimit (V4, seksioni 10).
 
## 7. Peshat sipas llojit të investimit
 
| Faktori | Residential | Commercial | Industrial |
|---|---|---|---|
| F1 Çmimi | 15 | 15 | 15 |
| F2 Sipërfaqja | 5 | 5 | 20 |
| F3 Qasja dhe rruga | 15 | 25 | 20 |
| F4 Infrastruktura | 20 | 15 | 20 |
| F5 Indeksi i ndërtimit | 10 | 15 | 10 |
| F6 Afërsia | 10 | 15 | 5 |
| F7 Pjerrësia | 10 | 5 | 10 |
| F8 Qetësia | 15 | 5 | 0 |
| **Gjithsej** | **100** | **100** | **100** |
 
Arsyetimi:
- Çmimi dhe sipërfaqja kontrollohen tashmë nga filtrat, prandaj peshat e tyre janë më të
  ulëta (përveç sipërfaqes për Industrial, ku hapësira shtesë ka vlerë reale).
- **Residential:** infrastruktura dhe qetësia janë më të rëndësishmet për një familje.
- **Commercial:** qasja dhe afërsia peshojnë më shumë (dukshmëria, klientët – BISEDAT 3).
- **Industrial:** sipërfaqja, qasja për kamionë dhe infrastruktura (sidomos rryma);
  qetësia nuk ndikon (pesha 0).
Faktori me peshë 0 shfaqet në analizë, por nuk ndikon as në pikë, as në mbulim.
 
## 8. Formula dhe mbulimi i të dhënave
 
### Suitability Score
 
    Score = Σ (pesha_i × pikët_i) / Σ pesha_i
 
Shumat llogariten **vetëm për faktorët e disponueshëm**. Pesha e faktorëve të
padisponueshëm hiqet nga emëruesi, kështu që peshat e tjera rishpërndahen
proporcionalisht. Rezultati rrumbullakohet në numër të plotë vetëm në fund
(0.5 rrumbullakohet lart).
 
### Mbulimi i të dhënave (Weighted Data Coverage)
 
    Mbulimi = Σ (pesha_i × pjesa e disponueshme_i) / Σ pesha_i × 100%
 
- Për faktorët e thjeshtë, pjesa e disponueshme është 1 (ka të dhëna) ose 0 (mungojnë).
- Për F4 dhe F6, pjesa e disponueshme është shuma e nën-peshave të njohura.
- Faktorët me peshë 0 nuk llogariten.
Mbulimi shfaqet gjithmonë, p.sh. *"Mbulimi i të dhënave: 85%"*.
Nëse **mbulimi < 70%**, parcela merr statusin ⚠️ **Kërkon verifikim** (seksioni 4.3).
 
Sistemi dhe AI **nuk hamendësojnë** vlera që mungojnë. Çdo vlerë që mungon shfaqet si
*"Informacion i padisponueshëm – kërkon verifikim"*.
 
## 9. Avantazhet, kufizimet dhe verifikimi
 
| Pikët e faktorit | Shfaqet si |
|---|---|
| ≥ 80 | **Avantazh** |
| 51–79 | Neutral (vetëm në shiritat e faktorëve) |
| ≤ 50 | **Kufizim** |
| i padisponueshëm | **Për verifikim** |
 
Faktorët me peshë 0 për llojin e zgjedhur nuk shfaqen si avantazh ose kufizim.
 
## 10. Informacioni për verifikim (nuk ndikon në pikë)
 
Verifikimi ligjor dhe analiza e rreziqeve janë **jashtë MVP-së** (HARTA.md, seksioni 4).
Këto informacione nuk pikëzohen, sepse një pikë do të nënkuptonte që aplikacioni i
garanton. Ato ndikojnë në **pranueshmëri** përmes paralajmërimeve (seksioni 4.3).
 
| # | Informacioni | Fusha | Vlerat |
|---|---|---|---|
| V1 | Pronësia dhe dokumentacioni | `ownership_status` | `i_deklaruar_rregullt`, `ne_procedure`, `i_panjohur` |
| V2 | Barrët juridike | `has_legal_encumbrance` | `true`, `false`, `null` |
| V3 | Rreziku nga përmbytjet | `flood_risk` | `i_ulet`, `mesatar`, `i_larte`, `null` |
| V4 | Rreziku mjedisor (ndotja) | `environmental_risk` | `i_ulet`, `mesatar`, `i_larte`, `null` |
 
Për çdo parcelë shfaqet gjithmonë:
*"Pronësia dhe barrët juridike duhet të verifikohen në kadastër dhe te noteri."*
 
Vlerat `i_panjohur` / `null` shfaqen si *"E padeklaruar – kërkon verifikim"*.
Të gjitha vlerat janë të deklaruara ose sintetike, **jo të verifikuara**.
 
Çdo parcelë shfaq edhe **burimin** (`source`) dhe **statusin e verifikimit**
(`verification_status`: `sintetike`, `e_deklaruar`, `e_verifikuar`).
Gjatë MVP-së, vlera është `sintetike`.
 
## 11. Informacioni shtesë
 
| Informacioni | Llogaritja | Ku përdoret |
|---|---|---|
| Çmimi për m² | `price_eur / area_m2` | Detajet e parcelës dhe Krahasimi |
 
Nuk pikëzohet, sepse çmimi është tashmë pjesë e F1 dhe do të numërohej dy herë.
 
## 12. Shembuj të zgjidhur (shërbejnë edhe si teste)
 
**Kërkesa:** buxheti €50,000 · sipërfaqja minimale 500 m²
 
**Parcela bazë:**
 
| Fusha | Vlera |
|---|---|
| Çmimi / sipërfaqja | €40,000 · 800 m² (€50/m²) |
| Rruga | `makadam`, `publike` |
| Infrastruktura | ujë ✔ · rrymë ✔ · kanalizim ✘ |
| Urbanistika | `banesore` · indeksi 0.4 |
| Largësitë | qendra 3 km · institucionet 2 km · transporti 0.8 km |
| Pjerrësia | 8% |
| Qetësia | `e_qete` |
| Verifikimi | `i_deklaruar_rregullt` · pa barrë · përmbytje `i_ulet` · mjedis `i_ulet` |
 
### Shembulli A – Residential → ✅ E pranueshme · **81** · mbulimi 100%
 
| Faktori | Llogaritja | Pikët | Pesha | Kontributi |
|---|---|---|---|---|
| F1 | r = 0.80 → 100 − 0.10/0.30 × 40 | 86.67 | 15 | 1300.0 |
| F2 | a = 1.60 ≥ 1.50 | 100 | 5 | 500.0 |
| F3 | makadam × publike = 60 × 1.0 | 60 | 15 | 900.0 |
| F4 | (0.40×100 + 0.30×100 + 0.30×0) / 1.00 | 70 | 20 | 1400.0 |
| F5 | 40 + (0.4 − 0.2)/0.4 × 60 | 70 | 10 | 700.0 |
| F6 | 0.30×91 + 0.40×85 + 0.30×91 | 88.6 | 10 | 886.0 |
| F7 | 100 − (8 − 5)/20 × 90 | 86.5 | 10 | 865.0 |
| F8 | `e_qete` | 100 | 15 | 1500.0 |
| | | | **100** | **8051.0** |
 
    Score = 8051 / 100 = 80.51 → 81
    Avantazhe: çmimi, sipërfaqja, afërsia, pjerrësia, qetësia
    Kufizime: asnjë · Neutral: qasja, infrastruktura, indeksi i ndërtimit
 
Largësitë e F6: qendra 3 km → 100 − 1/10 × 90 = 91 · institucionet 2 km → 100 − 1/6 × 90 = 85 ·
transporti 0.8 km → 100 − 0.3/3 × 90 = 91.
 
### Shembulli B – e njëjta parcelë, Commercial → ⛔ E papranueshme
 
Destinimi `banesore` nuk lejon investim komercial (seksioni 4.2).
 
Pikët teorike do të ishin **72** (F5 = 40 dhe F6 = 90.4 me peshat e Commercial), por
parcela **nuk rekomandohet** dhe në listë shfaqet vetëm arsyeja:
*"Destinimi banesor nuk lejon investim komercial."*
 
Ky shembull tregon pse pranueshmëria duhet të jetë e ndarë nga pikët: pa këtë rregull,
një parcelë ku investimi nuk lejohet do të dilte me 72 pikë.
 
### Shembulli C – Residential, me të dhëna që mungojnë → ⚠️ Kërkon verifikim · **84** · mbulimi 69%
 
Të njëjtat të dhëna, por: kanalizimi `null`, pjerrësia `null`, qetësia `null`.
 
| Faktori | Pikët | Pesha në pikë | Pjesa e disponueshme | Mbulimi |
|---|---|---|---|---|
| F1 | 86.67 | 15 | 1 | 15 |
| F2 | 100 | 5 | 1 | 5 |
| F3 | 60 | 15 | 1 | 15 |
| F4 | (0.40×100 + 0.30×100) / 0.70 = 100 | 20 | 0.70 | 14 |
| F5 | 70 | 10 | 1 | 10 |
| F6 | 88.6 | 10 | 1 | 10 |
| F7 | – | – | 0 | 0 |
| F8 | – | – | 0 | 0 |
| | | **75** | | **69** |
 
    Score = (1300 + 500 + 900 + 2000 + 700 + 886) / 75 = 6286 / 75 = 83.81 → 84
    Mbulimi = 69% < 70% → ⚠️ "Të dhëna të pamjaftueshme për vlerësim të besueshëm."
    Për verifikim: kanalizimi, pjerrësia, qetësia
 
Ky shembull tregon pse mbulimi është i domosdoshëm: me të dhëna më pak, pikët dalin më
të larta (84 > 81), sepse kanalizimi i panjohur nuk numërohet si mungesë. Mbulimi 69% e
zbulon këtë dhe e shënon rezultatin si të pasigurt.
 
### Shembulli D – Residential, rrugë private → ⚠️ Kërkon verifikim · **79** · mbulimi 100%
 
E njëjta parcelë bazë, por `road_ownership = private`.
 
    F3 = 60 × 0.8 = 48 → kontributi 15 × 48 = 720 (në vend të 900)
    Score = (8051 − 180) / 100 = 78.71 → 79
    Kufizim: qasja dhe rruga (48)
    Paralajmërim: "E drejta ligjore e kalimit duhet verifikuar."
 
## 13. Analiza e ndjeshmërisë (Sensitivity Analysis)
 
Qëllimi: të tregohet sa ndikojnë peshat në renditjen e parcelave, që rezultati të jetë i
argumentueshëm.
 
Metoda (pasi të plotësohet dataset-i sintetik):
1. Llogaritet renditja e parcelave me peshat e këtij dokumenti.
2. Çdo peshë ndryshohet me ±5 pikë (duke rishpërndarë diferencën proporcionalisht te
   peshat e tjera, që shuma të mbetet 100) dhe renditja llogaritet përsëri.
3. Matet sa shpesh ndryshojnë 3 parcelat e para dhe parcela e parë.
Rezultatet do të shënohen këtu dhe do të përdoren për të rishikuar peshat nëse renditja
rezulton shumë e ndjeshme ndaj një peshe të vetme.
 
| Ndryshimi | Ndryshon parcela e parë? | Ndryshimet në top 3 |
|---|---|---|
| *(do të plotësohet)* | | |
 
## 14. Roli i AI-së
 
- AI **merr** rezultatin e llogaritur: statusin e pranueshmërisë, pikët, faktorët,
  avantazhet, kufizimet, paralajmërimet, mbulimin dhe të dhënat që mungojnë.
- AI e **shpjegon** këtë rezultat me fjalë të thjeshta.
- AI **nuk** llogarit dhe **nuk** ndryshon pikët ose statusin.
- AI **nuk** shton karakteristika që nuk janë në databazë.
- AI **nuk** jep vlerësim ligjor dhe **nuk** parashikon çmime.
- Kur AI dështon, aplikacioni shfaq analizën e strukturuar pa shpjegimin.
## 15. Faktorë të shqyrtuar, por jo të përfshirë në MVP
 
| Faktori | Vendimi | Arsyeja |
|---|---|---|
| Forma e parcelës, gjerësia e frontit | Për v2 | Të dhëna të vështira për t'u siguruar; shqyrtohen pas reagimeve të përdoruesve |
| Kushtet e tokës | Jashtë MVP-së | Analizë gjeologjike (HARTA §4) |
| Potenciali i rritjes së vlerës | Jashtë MVP-së | Parashikimi i çmimeve është jashtë MVP-së (HARTA §4); rrezik spekulimi nga AI |
 
## 16. Ndryshimet
 
Pragjet dhe peshat ndryshohen vetëm me marrëveshje të ekipit dhe shënohen këtu.
 
| Data | Versioni | Ndryshimi | Miratuar nga |
|---|---|---|---|
| 28.11.2026 | 0.1 | Draft fillestar me 6 faktorë | – |
| 28.11.2026 | 0.2 | 8 faktorë; informacioni për verifikim; çmimi për m² | – |
| 28.11.2026 | 1.0 | `Business` → `Industrial`; pranueshmëria e ndarë nga pikët (destinimi dhe mungesa e qasjes si pengesa kritike); formula të vazhdueshme; nën-pesha për infrastrukturën dhe afërsinë; rruga private me koeficient dhe paralajmërim; qetësia e ndarë nga rreziku mjedisor (V4); mbulimi i ponderuar i të dhënave; peshat e reja; plani i analizës së ndjeshmërisë | Në pritje |
 
---
 
-- AI: po. Dokumenti u përgatit me ndihmën e Claude, mbi bazën e BISEDAT.md, HARTA.md dhe propozimeve të ekipit. Shembujt u verifikuan me llogaritje në kod. Pragjet dhe peshat i rishikon dhe i miraton ekipi.
 
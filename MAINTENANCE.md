# Underhåll av salongskartan

## Köra och testa lokalt

Öppna PowerShell i projektmappen. Använd Node.js 22.12 eller en senare kompatibel version.

```powershell
npm.cmd ci
npm.cmd run dev
```

Öppna adressen som Vite skriver ut, normalt `http://127.0.0.1:5173/`. Lägg till `?theme=huv` för Hårets underbara värld eller `?theme=neutral` för det neutrala temat. Använd `?embed=true` för den inbäddade vyn, exempelvis `?theme=huv&embed=true`.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
```

Webbläsartesterna använder Google Chrome och startar vid behov en lokal förhandsvisning. För manuell granskning av produktionsbygget, kör `npm.cmd run preview` efter bygget.

## Uppdatera salongsregistret

[Salongsregistret](public/data/salons.json) är en UTF-8-kodad JSON-lista. Behåll salongens `id` vid uppdateringar och använd `null` för uppgifter som saknas. Spara utbildningar per person i `people[].educations` och allmänna uppgifter från det äldre nätverksregistret i `legacy`. Använd `true` för registrerad certifiering (`scalpCertified`) och appanvändning (`haranalysApp`). För `daikonRetailer` betyder `true` bekräftat ja, `false` bekräftat nej och `null` okänd aktuell status. En tidigare DAIKON-symbol kan ge ett märke när aktuell status är okänd.

Excel-importen läser bladet **Salongsregister** och skriver över registret. Spara en kopia före omimport och granska diffen efteråt, särskilt app- och certifieringsfält som lagts till i JSON. Vid oförändrad adress kan importen behålla tidigare kartpositioner. Importen tillämpar även granskade kart- och registerrättelser. [Kartkorrigeringar](scripts/map-corrections.json) · [Registerkorrigeringar](scripts/registry-corrections.json).

```powershell
node scripts/import-register.mjs 'C:/register/Haranalys_salongregister.xlsx'
```

Geokodning görs som ett separat manuellt arbete med [geokodningsskriptet](scripts/geocode-register.mjs). En körning utan flaggor granskar sparade svar och `--apply` för över godkända träffar från cachen. Excelfiler, rapporter och geokodningscache ligger lokalt. Läs leverantörens villkor inför nya uppslag. [Nominatims användningspolicy](https://operations.osmfoundation.org/policies/nominatim/).

## Publicera och konfigurera bakgrundskartan

`npm run build` skapar den statiska webbplatsen i `dist/`. Byggkommando och publiceringsmapp finns i [Netlify-konfigurationen](netlify.toml). Använd webbplatsens adress med `embed=true` i din iframes `src` för att bädda in kartan.

[Kartkonfigurationen](public/map-config.json) styr bakgrundskartan och dess källangivelse. Standardkartan använder OpenStreetMap. [Villkor för kartplattor](https://operations.osmfoundation.org/policies/tiles/) · [OpenStreetMaps licens och källangivelse](https://www.openstreetmap.org/copyright).

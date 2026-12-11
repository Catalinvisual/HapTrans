// Compact 7-language tables for the financial screens added on top of the main
// `fc_*` catalogue: technical missing-field names, VAT/FX/toll rate entry,
// quote versions and report titles. One row per key guarantees that all seven
// languages stay in sync — a language can never silently miss a key.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

export const LANGS = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;

/** [ro, en, nl, de, fr, es, pl] */
export type CompactRow = [string, string, string, string, string, string, string];

export type CompactTable = Record<string, CompactRow>;

/**
 * Backend field identifiers (`missingFields`) are technical names. They are
 * translated here so a controller never reads `purchasePrice/depreciationMonths
 * or leasingMonthly` in the interface.
 */
export const MISSING_FIELDS: CompactTable = {
  costPerKm: ['Tarif €/km', '€/km rate', '€/km-tarief', '€/km-Satz', 'Tarif €/km', 'Tarifa €/km', 'Stawka €/km'],
  fixedCostPerDay: ['Cost fix/zi', 'Fixed cost/day', 'Vaste kosten/dag', 'Fixkosten/Tag', 'Coût fixe/jour', 'Coste fijo/día', 'Koszt stały/dzień'],
  maintenanceCostPerKm: ['Mentenanță/km', 'Maintenance/km', 'Onderhoud/km', 'Wartung/km', 'Entretien/km', 'Mantenimiento/km', 'Serwis/km'],
  'fuelConsumption/fuelPricePerLiter': ['Consum și preț combustibil', 'Fuel consumption and price', 'Verbruik en brandstofprijs', 'Verbrauch und Kraftstoffpreis', 'Consommation et prix carburant', 'Consumo y precio combustible', 'Zużycie i cena paliwa'],
  tireCostPerKm: ['Anvelope/km', 'Tyres/km', 'Banden/km', 'Reifen/km', 'Pneus/km', 'Neumáticos/km', 'Opony/km'],
  insuranceMonthly: ['Asigurare/lună', 'Insurance/month', 'Verzekering/maand', 'Versicherung/Monat', 'Assurance/mois', 'Seguro/mes', 'Ubezpieczenie/mies.'],
  roadTaxAnnual: ['Taxă de drum/an', 'Road tax/year', 'Wegenbelasting/jaar', 'Kfz-Steuer/Jahr', 'Taxe routière/an', 'Impuesto de circulación/año', 'Podatek drogowy/rok'],
  apkCostAnnual: ['Inspecție tehnică/an', 'Technical inspection/year', 'APK/jaar', 'HU/AU pro Jahr', 'Contrôle technique/an', 'ITV/año', 'Badanie techniczne/rok'],
  'purchasePrice/depreciationMonths or leasingMonthly': ['Preț achiziție/luni amortizare sau leasing lunar', 'Purchase price/depreciation months or monthly leasing', 'Aankoopprijs/afschrijvingsmaanden of maandlease', 'Kaufpreis/Abschreibungsmonate oder Monatsleasing', 'Prix d’achat/mois d’amortissement ou leasing mensuel', 'Precio de compra/meses de amortización o leasing mensual', 'Cena zakupu/miesiące amortyzacji lub leasing miesięczny'],
  fixedCostProfile: ['Profil de cost fix', 'Fixed cost profile', 'Profiel vaste kosten', 'Fixkostenprofil', 'Profil de coûts fixes', 'Perfil de costes fijos', 'Profil kosztów stałych'],
  variableCostProfile: ['Profil de cost variabil', 'Variable cost profile', 'Profiel variabele kosten', 'Variable-Kosten-Profil', 'Profil de coûts variables', 'Perfil de costes variables', 'Profil kosztów zmiennych'],
  driverCostProfile: ['Profil de cost al șoferului', 'Driver cost profile', 'Chauffeurskostenprofiel', 'Fahrerkostenprofil', 'Profil de coût chauffeur', 'Perfil de coste del conductor', 'Profil kosztu kierowcy'],
  payMode: ['Mod de plată șofer', 'Driver pay mode', 'Loonvorm chauffeur', 'Fahrer-Lohnart', 'Mode de paie chauffeur', 'Modo de pago conductor', 'Tryb wynagrodzenia kierowcy'],
  payRate: ['Tarif de plată', 'Pay rate', 'Loontarief', 'Lohnsatz', 'Taux de paie', 'Tarifa de pago', 'Stawka wynagrodzenia'],
  costPerDay: ['Cost/zi șofer', 'Driver cost/day', 'Kosten/dag chauffeur', 'Fahrerkosten/Tag', 'Coût/jour chauffeur', 'Coste/día conductor', 'Koszt/dzień kierowcy'],
  costPerHour: ['Cost/oră șofer', 'Driver cost/hour', 'Kosten/uur chauffeur', 'Fahrerkosten/Stunde', 'Coût/heure chauffeur', 'Coste/hora conductor', 'Koszt/godzina kierowcy'],
  fixedMonthly: ['Cost fix lunar', 'Monthly fixed cost', 'Maandelijkse vaste kosten', 'Monatliche Fixkosten', 'Coût fixe mensuel', 'Coste fijo mensual', 'Koszt stały miesięczny'],
  driverMonthly: ['Cost lunar șofer', 'Monthly driver cost', 'Maandelijkse chauffeurskosten', 'Monatliche Fahrerkosten', 'Coût mensuel chauffeur', 'Coste mensual conductor', 'Miesięczny koszt kierowcy'],
  variableCostPerKm: ['Cost variabil/km', 'Variable cost/km', 'Variabele kosten/km', 'Variable Kosten/km', 'Coût variable/km', 'Coste variable/km', 'Koszt zmienny/km'],
  revenuePerKm: ['Venit/km', 'Revenue/km', 'Opbrengst/km', 'Erlös/km', 'Revenu/km', 'Ingresos/km', 'Przychód/km'],
  avgTripKm: ['Km medii/cursă', 'Average km/trip', 'Gem. km/rit', 'Durchschnitt km/Tour', 'Km moyens/trajet', 'Km medios/viaje', 'Średnie km/trasę'],
  revenuePerTruckMonth: ['Venit/camion/lună', 'Revenue/truck/month', 'Opbrengst/vrachtwagen/maand', 'Erlös/Lkw/Monat', 'Revenu/camion/mois', 'Ingresos/camión/mes', 'Przychód/ciągnik/miesiąc'],
  kmPerTruckMonth: ['Km/camion/lună', 'Km/truck/month', 'Km/vrachtwagen/maand', 'Km/Lkw/Monat', 'Km/camion/mois', 'Km/camión/mes', 'Km/ciągnik/miesiąc'],
  monthlyDriverCost: ['Cost șofer/lună', 'Driver cost/month', 'Chauffeurskosten/maand', 'Fahrerkosten/Monat', 'Coût chauffeur/mois', 'Coste conductor/mes', 'Koszt kierowcy/mies.'],
  monthlyFinancePerTruck: ['Leasing/camion/lună', 'Finance/truck/month', 'Financiering/vrachtwagen/maand', 'Finanzierung/Lkw/Monat', 'Financement/camion/mois', 'Financiación/camión/mes', 'Finansowanie/ciągnik/mies.'],
  monthlyFixedPerTruck: ['Cost fix/camion/lună', 'Fixed cost/truck/month', 'Vaste kosten/vrachtwagen/maand', 'Fixkosten/Lkw/Monat', 'Coût fixe/camion/mois', 'Coste fijo/camión/mes', 'Koszt stały/ciągnik/mies.'],
  monthlyOverheadPerTruck: ['Costuri generale/camion/lună', 'Overhead/truck/month', 'Overhead/vrachtwagen/maand', 'Gemeinkosten/Lkw/Monat', 'Frais généraux/camion/mois', 'Gastos generales/camión/mes', 'Koszty ogólne/ciągnik/mies.'],
  purchasePricePerTruck: ['Preț achiziție/camion', 'Purchase price/truck', 'Aankoopprijs/vrachtwagen', 'Kaufpreis/Lkw', 'Prix d’achat/camion', 'Precio de compra/camión', 'Cena zakupu/ciągnik'],
  grossMonthly: ['Salariu brut lunar', 'Gross monthly salary', 'Bruto maandloon', 'Bruttomonatslohn', 'Salaire brut mensuel', 'Salario bruto mensual', 'Wynagrodzenie brutto mies.'],
  employerSocialPct: ['Contribuții angajator %', 'Employer social %', 'Werkgeverslasten %', 'Arbeitgeberanteil %', 'Charges patronales %', 'Cotización patronal %', 'Składki pracodawcy %'],
  pensionPct: ['Pensie %', 'Pension %', 'Pensioen %', 'Rente %', 'Retraite %', 'Pensión %', 'Emerytura %'],
  holidayAllowancePct: ['Indemnizație concediu %', 'Holiday allowance %', 'Vakantiegeld %', 'Urlaubsgeld %', 'Indemnité congés %', 'Paga vacacional %', 'Dodatek urlopowy %'],
  overtimeMultiplier: ['Coeficient ore suplimentare', 'Overtime multiplier', 'Overurenfactor', 'Überstundenfaktor', 'Coefficient heures sup.', 'Multiplicador horas extra', 'Mnożnik nadgodzin'],
  amount: ['Sumă', 'Amount', 'Bedrag', 'Betrag', 'Montant', 'Importe', 'Kwota'],
  rate: ['Cotă', 'Rate', 'Tarief', 'Satz', 'Taux', 'Tasa', 'Stawka'],
  distanceKm: ['Distanță (km)', 'Distance (km)', 'Afstand (km)', 'Entfernung (km)', 'Distance (km)', 'Distancia (km)', 'Dystans (km)'],
  truckId: ['Camion', 'Truck', 'Vrachtwagen', 'Lkw', 'Camion', 'Camión', 'Ciężarówka'],
  driverId: ['Șofer', 'Driver', 'Chauffeur', 'Fahrer', 'Chauffeur', 'Conductor', 'Kierowca'],
  taxRatePct: ['Impozit pe profit (%)', 'Profit tax rate (%)', 'Winstbelasting (%)', 'Gewinnsteuer (%)', 'Impôt sur le bénéfice (%)', 'Impuesto de sociedades (%)', 'Podatek dochodowy (%)'],
  openingCashBalance: ['Sold inițial de numerar', 'Opening cash balance', 'Beginsaldo cash', 'Anfangsbestand liquide Mittel', 'Solde de trésorerie initial', 'Saldo inicial de tesorería', 'Saldo otwarcia gotówki'],
  currency: ['Valută', 'Currency', 'Valuta', 'Währung', 'Devise', 'Moneda', 'Waluta'],
  'tariff not transcribed': ['Tarif netranscris din sursa oficială', 'Tariff not transcribed from the official source', 'Tarief niet overgenomen uit officiële bron', 'Tarif nicht aus amtlicher Quelle übernommen', 'Tarif non repris de la source officielle', 'Tarifa no transcrita de la fuente oficial', 'Taryfa nieprzepisana z oficjalnego źródła'],
  'distance or days missing': ['Lipsesc distanța sau zilele', 'Distance or days missing', 'Afstand of dagen ontbreken', 'Entfernung oder Tage fehlen', 'Distance ou jours manquants', 'Falta distancia o días', 'Brakuje dystansu lub dni'],
  'no driver cost rule valid on this date': ['Nicio regulă de cost șofer valabilă la această dată', 'No driver cost rule valid on this date', 'Geen geldige chauffeurskostenregel op deze datum', 'Keine gültige Fahrerkostenregel zu diesem Datum', 'Aucune règle de coût chauffeur valable à cette date', 'Ninguna regla de coste de conductor válida en esta fecha', 'Brak reguły kosztu kierowcy na tę datę'],
  'no VAT rule valid for this country and date': ['Nicio regulă de TVA valabilă pentru această țară și dată', 'No VAT rule valid for this country and date', 'Geen geldige btw-regel voor dit land en deze datum', 'Keine gültige MwSt.-Regel für dieses Land und Datum', 'Aucune règle de TVA valable pour ce pays et cette date', 'Ninguna regla de IVA válida para este país y fecha', 'Brak reguły VAT dla tego kraju i daty'],
  'no tariff valid for this country and date': ['Niciun tarif valabil pentru această țară și dată', 'No tariff valid for this country and date', 'Geen geldig tarief voor dit land en deze datum', 'Kein gültiger Tarif für dieses Land und Datum', 'Aucun tarif valable pour ce pays et cette date', 'Ninguna tarifa válida para este país y fecha', 'Brak taryfy dla tego kraju i daty'],
  'finance settings openingCashBalance': ['Soldul inițial din setările financiare', 'Opening cash balance in financial settings', 'Beginsaldo in financiële instellingen', 'Anfangsbestand in den Finanzeinstellungen', 'Solde initial dans les paramètres financiers', 'Saldo inicial en ajustes financieros', 'Saldo otwarcia w ustawieniach finansowych'],
  ar_due_dates: ['Termene de încasare din facturi', 'Invoice due dates', 'Factuurvervaldata', 'Fälligkeiten der Rechnungen', 'Échéances des factures', 'Vencimientos de facturas', 'Terminy płatności faktur'],
  'invoice due_date': ['Data scadentă a facturii', 'Invoice due date', 'Vervaldatum factuur', 'Fälligkeitsdatum der Rechnung', 'Date d’échéance de facture', 'Fecha de vencimiento', 'Termin płatności faktury'],
  unpaid_settlements: ['Decontări șofer neplătite', 'Unpaid driver settlements', 'Onbetaalde chauffeursafrekeningen', 'Unbezahlte Fahrerabrechnungen', 'Décomptes chauffeurs impayés', 'Liquidaciones de conductor impagadas', 'Nieopłacone rozliczenia kierowców'],
  monthly_payroll: ['Stat de plată lunar', 'Monthly payroll', 'Maandelijkse loonlijst', 'Monatliche Lohnsumme', 'Paie mensuelle', 'Nómina mensual', 'Miesięczna lista płac'],
  monthly_truck_fixed: ['Costuri fixe lunare camioane', 'Monthly truck fixed costs', 'Maandelijkse vaste kosten vrachtwagens', 'Monatliche Lkw-Fixkosten', 'Coûts fixes mensuels camions', 'Costes fijos mensuales camiones', 'Miesięczne koszty stałe ciągników'],
  monthly_expenses_run_rate: ['Cheltuieli lunare recurente', 'Monthly expenses run rate', 'Maandelijks kostenniveau', 'Monatliche Ausgabenrate', 'Rythme mensuel des dépenses', 'Ritmo mensual de gastos', 'Miesięczny poziom wydatków'],
  collection_assumption: ['Ipoteză de încasare', 'Collection assumption', 'Aanname incasso', 'Zahlungsannahme', 'Hypothèse d’encaissement', 'Supuesto de cobro', 'Założenie windykacji'],
  period_trips: ['Curse din perioadă', 'Trips in the period', 'Ritten in de periode', 'Touren im Zeitraum', 'Trajets de la période', 'Viajes del periodo', 'Trasy w okresie'],
  'invoices are collected on their due date': ['facturile se încasează la scadență', 'invoices are collected on their due date', 'facturen worden op vervaldatum geïnd', 'Rechnungen werden am Fälligkeitstag beglichen', 'les factures sont encaissées à échéance', 'las facturas se cobran en su vencimiento', 'faktury są opłacane w terminie'],
};

/** Cost categories used by the breakdown chart and drill-downs. */
export const COST_CATEGORIES: CompactTable = {
  fuel: ['Combustibil', 'Fuel', 'Brandstof', 'Kraftstoff', 'Carburant', 'Combustible', 'Paliwo'],
  toll: ['Taxe de drum', 'Tolls', 'Weghffingen', 'Maut', 'Péages', 'Peajes', 'Opłaty drogowe'],
  maintenance: ['Mentenanță', 'Maintenance', 'Onderhoud', 'Wartung', 'Entretien', 'Mantenimiento', 'Serwis'],
  driver: ['Șofer', 'Driver', 'Chauffeur', 'Fahrer', 'Chauffeur', 'Conductor', 'Kierowca'],
  salary: ['Salarii', 'Salaries', 'Lonen', 'Löhne', 'Salaires', 'Salarios', 'Wynagrodzenia'],
  accounting: ['Contabilitate', 'Accounting', 'Boekhouding', 'Buchhaltung', 'Comptabilité', 'Contabilidad', 'Księgowość'],
  admin: ['Administrativ', 'Admin', 'Administratief', 'Verwaltung', 'Administratif', 'Administración', 'Administracja'],
  depreciation: ['Amortizare', 'Depreciation', 'Afschrijving', 'Abschreibung', 'Amortissement', 'Amortización', 'Amortyzacja'],
  insurance: ['Asigurări', 'Insurance', 'Verzekering', 'Versicherung', 'Assurance', 'Seguros', 'Ubezpieczenia'],
  carrier: ['Transportatori', 'Carriers', 'Vervoerders', 'Frachtführer', 'Transporteurs', 'Transportistas', 'Przewoźnicy'],
  other: ['Altele', 'Other', 'Overig', 'Sonstige', 'Autre', 'Otro', 'Inne'],
};

/** Order cost estimator (cost model + client price). */
export const COST_ESTIMATE: CompactTable = {
  ce_truck: ['Camion pentru estimare', 'Truck for estimate', 'Vrachtwagen voor schatting', 'LKW für Schätzung', 'Camion pour l’estimation', 'Camión para la estimación', 'Ciężarówka do wyceny'],
  ce_driver: ['Șofer pentru estimare', 'Driver for estimate', 'Chauffeur voor schatting', 'Fahrer für Schätzung', 'Chauffeur pour l’estimation', 'Conductor para la estimación', 'Kierowca do wyceny'],
  ce_none: ['Fără selecție', 'Not selected', 'Niet geselecteerd', 'Nicht ausgewählt', 'Non sélectionné', 'Sin seleccionar', 'Nie wybrano'],
  ce_tms_note: [
    'Consumul, prețul motorinei, mentenanța, costurile fixe, șoferul și taxele de drum se preiau din datele TMS; prețul clientului folosește exact tarifele de pe site.',
    'Fuel use, diesel price, maintenance, fixed costs, driver and tolls come from TMS data; the client price uses exactly the website tariffs.',
    'Brandstofverbruik, dieselprijs, onderhoud, vaste kosten, chauffeur en tol komen uit de TMS-gegevens; de klantprijs gebruikt exact de website-tarieven.',
    'Verbrauch, Dieselpreis, Wartung, Fixkosten, Fahrer und Maut stammen aus den TMS-Daten; der Kundenpreis nutzt genau die Website-Tarife.',
    'Consommation, prix du gazole, entretien, coûts fixes, chauffeur et péages proviennent des données TMS ; le prix client utilise exactement les tarifs du site.',
    'El consumo, el precio del gasóleo, el mantenimiento, los costes fijos, el conductor y los peajes provienen de los datos del TMS; el precio al cliente usa exactamente las tarifas de la web.',
    'Zużycie paliwa, cena oleju napędowego, serwis, koszty stałe, kierowca i opłaty drogowe pochodzą z danych TMS; cena dla klienta używa dokładnie taryf ze strony.',
  ],
  ce_distance: ['Distanță manuală (km)', 'Manual distance (km)', 'Handmatige afstand (km)', 'Manuelle Distanz (km)', 'Distance manuelle (km)', 'Distancia manual (km)', 'Dystans ręczny (km)'],
  ce_toll: ['Taxe rutiere (€)', 'Road tolls (€)', 'Tolheffingen (€)', 'Maut (€)', 'Péages (€)', 'Peajes (€)', 'Opłaty drogowe (€)'],
  ce_toll_hint: ['opțional, dacă rutarea nu le returnează', 'optional, if routing does not return them', 'optioneel, als de routering ze niet geeft', 'optional, wenn die Routenplanung sie nicht liefert', 'facultatif, si le routage ne les fournit pas', 'opcional, si el enrutado no los devuelve', 'opcjonalnie, jeśli trasowanie ich nie zwraca'],
  ce_margin: ['Marjă de profit (%)', 'Profit margin (%)', 'Winstmarge (%)', 'Gewinnmarge (%)', 'Marge bénéficiaire (%)', 'Margen de beneficio (%)', 'Marża zysku (%)'],
  ce_margin_hint: ['din tarifele configurate', 'from the configured tariffs', 'uit de ingestelde tarieven', 'aus den konfigurierten Tarifen', 'd’après les tarifs configurés', 'según las tarifas configuradas', 'z skonfigurowanych taryf'],
  ce_from_cost: ['Preț din cost intern + marjă', 'Price from internal cost + margin', 'Prijs uit interne kost + marge', 'Preis aus internen Kosten + Marge', 'Prix à partir du coût interne + marge', 'Precio desde coste interno + margen', 'Cena z kosztu wewnętrznego + marża'],
  ce_from_tariff: ['Preț din tarife (cost incomplet)', 'Price from tariffs (cost incomplete)', 'Prijs uit tarieven (kost onvolledig)', 'Preis aus Tarifen (Kosten unvollständig)', 'Prix d’après les tarifs (coût incomplet)', 'Precio según tarifas (coste incompleto)', 'Cena z taryf (koszt niekompletny)'],
  ce_break_even: ['Prag de rentabilitate', 'Break-even price', 'Break-evenprijs', 'Break-even-Preis', 'Prix d’équilibre', 'Precio de equilibrio', 'Cena progu rentowności'],
  ce_margin_applied: ['Marjă aplicată', 'Applied margin', 'Toegepaste marge', 'Angewandte Marge', 'Marge appliquée', 'Margen aplicado', 'Zastosowana marża'],
  ce_distance_hint: ['opțional, dacă rutarea nu e disponibilă', 'optional, if routing is unavailable', 'optioneel, als routing niet beschikbaar is', 'optional, wenn Routing nicht verfügbar ist', 'facultatif, si le calcul d’itinéraire est indisponible', 'opcional, si el cálculo de ruta no está disponible', 'opcjonalnie, gdy wyznaczanie trasy jest niedostępne'],
  ce_vehicle: ['Vehicul (mentenanță + costuri fixe)', 'Vehicle (maintenance + fixed)', 'Voertuig (onderhoud + vast)', 'Fahrzeug (Wartung + Fixkosten)', 'Véhicule (entretien + fixes)', 'Vehículo (mantenimiento + fijos)', 'Pojazd (serwis + stałe)'],
  ce_client_price: ['Preț client recomandat', 'Recommended client price', 'Aanbevolen klantprijs', 'Empfohlener Kundenpreis', 'Prix client recommandé', 'Precio recomendado al cliente', 'Zalecana cena dla klienta'],
  ce_same_as_web: ['Identic cu estimarea de pe site', 'Same as the website estimate', 'Zelfde als de schatting op de site', 'Identisch mit der Website-Schätzung', 'Identique à l’estimation du site', 'Igual que la estimación de la web', 'Tak samo jak wycena na stronie'],
  ce_range: ['Interval estimat', 'Estimated range', 'Geschatte bandbreedte', 'Geschätzter Bereich', 'Fourchette estimée', 'Intervalo estimado', 'Szacowany zakres'],
  ce_apply_price: ['Aplică prețul', 'Apply price', 'Prijs toepassen', 'Preis übernehmen', 'Appliquer le prix', 'Aplicar precio', 'Zastosuj cenę'],
  ce_incomplete: ['Cost incomplet — lipsesc date', 'Incomplete cost — missing data', 'Onvolledige kosten — gegevens ontbreken', 'Unvollständige Kosten — Daten fehlen', 'Coût incomplet — données manquantes', 'Coste incompleto — faltan datos', 'Koszt niekompletny — brak danych'],
  ce_partial_total: ['Cost parțial', 'Partial cost', 'Gedeeltelijke kosten', 'Teilkosten', 'Coût partiel', 'Coste parcial', 'Koszt częściowy'],
  ce_included: ['inclus în tarif', 'included in rate', 'inbegrepen in tarief', 'im Tarif enthalten', 'inclus dans le tarif', 'incluido en la tarifa', 'w stawce'],
};

/** Shared labels for the finance screens. */
export const COMMON: CompactTable = {
  asset_type: ['Tip', 'Type', 'Type', 'Typ', 'Type', 'Tipo', 'Typ'],
  calculate: ['Calculează', 'Calculate', 'Berekenen', 'Berechnen', 'Calculer', 'Calcular', 'Oblicz'],
  last_run: ['Ultima calculare', 'Last run', 'Laatst berekend', 'Zuletzt berechnet', 'Dernier calcul', 'Último cálculo', 'Ostatnie obliczenie'],
  scenarios_ready: ['Scenarii calculate', 'Scenarios calculated', 'Scenario’s berekend', 'Szenarien berechnet', 'Scénarios calculés', 'Escenarios calculados', 'Scenariusze obliczone'],
  drill_hint: ['Click pe o bară sau pe o felie pentru documentele din spate.', 'Click a bar or a slice to see the underlying documents.', 'Klik op een balk of taartpunt voor de onderliggende documenten.', 'Klick auf Balken oder Segment für die zugrunde liegenden Belege.', 'Cliquez sur une barre ou un secteur pour voir les documents sous-jacents.', 'Haz clic en una barra o sector para ver los documentos subyacentes.', 'Kliknij słupek lub wycinek, aby zobaczyć dokumenty źródłowe.'],
  drill_orders: ['Comenzi în perioadă', 'Orders in the period', 'Ritten in de periode', 'Aufträge im Zeitraum', 'Commandes de la période', 'Pedidos del periodo', 'Zamówienia w okresie'],
  drill_documents: ['Documente de cost', 'Cost documents', 'Kostendocumenten', 'Kostenbelege', 'Documents de coût', 'Documentos de coste', 'Dokumenty kosztowe'],
  configure_governance: ['Configurează în Guvernanță', 'Configure in Governance', 'Instellen in Bestuur', 'In Governance festlegen', 'Configurer dans Gouvernance', 'Configurar en Gobernanza', 'Skonfiguruj w Nadzorze'],
  close: ['Închide', 'Close', 'Sluiten', 'Schließen', 'Fermer', 'Cerrar', 'Zamknij'],
  no_rows: ['Nicio înregistrare pentru perioada aleasă.', 'No records for the selected period.', 'Geen records voor de gekozen periode.', 'Keine Einträge im gewählten Zeitraum.', 'Aucun enregistrement pour la période choisie.', 'Sin registros para el periodo elegido.', 'Brak wpisów w wybranym okresie.'],
  description: ['Descriere', 'Description', 'Omschrijving', 'Beschreibung', 'Description', 'Descripción', 'Opis'],
  order: ['Comandă', 'Order', 'Order', 'Auftrag', 'Commande', 'Pedido', 'Zamówienie'],
  cost: ['Cost', 'Cost', 'Kosten', 'Kosten', 'Coût', 'Coste', 'Koszt'],
  amount: ['Sumă', 'Amount', 'Bedrag', 'Betrag', 'Montant', 'Importe', 'Kwota'],
  date: ['Data', 'Date', 'Datum', 'Datum', 'Date', 'Fecha', 'Data'],
  total: ['Total', 'Total', 'Totaal', 'Gesamt', 'Total', 'Total', 'Razem'],
  adj_other: ['Altele', 'Other', 'Overig', 'Sonstige', 'Autre', 'Otro', 'Inne'],
  adj_revenue: ['Venit', 'Revenue', 'Opbrengst', 'Erlös', 'Revenu', 'Ingresos', 'Przychód'],
  adj_cost: ['Cost', 'Cost', 'Kosten', 'Kosten', 'Coût', 'Coste', 'Koszt'],
  adj_accrual: ['Angajament', 'Accrual', 'Toerekening', 'Abgrenzung', 'Provision', 'Devengo', 'Rozliczenie międzyokresowe'],
  adj_correction: ['Corecție', 'Correction', 'Correctie', 'Korrektur', 'Correction', 'Corrección', 'Korekta'],
};

/** VAT / FX / toll rate entry screen. */
export const RATES: CompactTable = {
  tab_rates: ['Cote & tarife', 'Rates & tariffs', 'Tarieven & heffingen', 'Sätze & Tarife', 'Taux & tarifs', 'Tasas y tarifas', 'Stawki i taryfy'],
  rates_hint: ['Cotele se aplică pe dată: o modificare oficială nu rescrie documentele emise deja.', 'Rates apply by date: an official change never rewrites documents already issued.', 'Tarieven gelden per datum: een wijziging herschrijft uitgegeven documenten niet.', 'Sätze gelten je Datum: eine Änderung überschreibt bereits ausgestellte Dokumente nicht.', 'Les taux s’appliquent par date : une modification ne réécrit pas les documents déjà émis.', 'Las tasas se aplican por fecha: un cambio no reescribe documentos ya emitidos.', 'Stawki obowiązują od daty: zmiana nie przepisuje już wystawionych dokumentów.'],
  vat_section: ['Cote de TVA', 'VAT rates', 'Btw-tarieven', 'MwSt.-Sätze', 'Taux de TVA', 'Tipos de IVA', 'Stawki VAT'],
  vat_hint: ['Cotă pe țară și tip de operațiune, cu valabilitate. Regulile sunt folosite de calculul de TVA al serverului.', 'Rate per country and operation type, with validity. The server VAT calculation uses these rules.', 'Tarief per land en bewerking, met geldigheid. De btw-berekening op de server gebruikt deze regels.', 'Satz pro Land und Vorgangsart mit Gültigkeit. Die MwSt.-Berechnung des Servers nutzt diese Regeln.', 'Taux par pays et type d’opération, avec validité. Le calcul de TVA du serveur utilise ces règles.', 'Tasa por país y tipo de operación, con vigencia. El cálculo de IVA del servidor usa estas reglas.', 'Stawka według kraju i typu operacji, z ważnością. Serwerowy VAT korzysta z tych reguł.'],
  country: ['Țară', 'Country', 'Land', 'Land', 'Pays', 'País', 'Kraj'],
  operation: ['Operațiune', 'Operation', 'Bewerking', 'Vorgang', 'Opération', 'Operación', 'Operacja'],
  op_transport: ['Transport', 'Transport', 'Transport', 'Transport', 'Transport', 'Transporte', 'Transport'],
  op_freight: ['Freight', 'Freight', 'Vracht', 'Fracht', 'Fret', 'Flete', 'Fracht'],
  op_other: ['Altele', 'Other', 'Overig', 'Sonstige', 'Autre', 'Otro', 'Inne'],
  rate_pct: ['Cotă (%)', 'Rate (%)', 'Tarief (%)', 'Satz (%)', 'Taux (%)', 'Tasa (%)', 'Stawka (%)'],
  reverse_charge: ['Taxare inversă', 'Reverse charge', 'Verlegging', 'Reverse Charge', 'Autoliquidation', 'Inversión del sujeto pasivo', 'Odwrotne obciążenie'],
  deductible_pct: ['TVA deductibilă (%)', 'Deductible VAT (%)', 'Aftrekbare btw (%)', 'Abzugsfähige MwSt. (%)', 'TVA déductible (%)', 'IVA deducible (%)', 'VAT odliczalny (%)'],
  valid_from: ['Valabil de la', 'Valid from', 'Geldig vanaf', 'Gültig ab', 'Valable du', 'Válido desde', 'Obowiązuje od'],
  valid_to: ['Valabil până la', 'Valid to', 'Geldig tot', 'Gültig bis', 'Valable au', 'Válido hasta', 'Obowiązuje do'],
  source: ['Sursă', 'Source', 'Bron', 'Quelle', 'Source', 'Fuente', 'Źródło'],
  zero_reason: ['Motiv cotă zero', 'Zero-rate reason', 'Reden nultarief', 'Grund Nullsatz', 'Motif taux zéro', 'Motivo tipo cero', 'Powód stawki zerowej'],
  add: ['Adaugă', 'Add', 'Toevoegen', 'Hinzufügen', 'Ajouter', 'Añadir', 'Dodaj'],
  list: ['Reguli existente', 'Existing rules', 'Bestaande regels', 'Bestehende Regeln', 'Règles existantes', 'Reglas existentes', 'Istniejące reguły'],
  empty: ['Nu există încă reguli. Adaugă prima regulă din sursa oficială.', 'No rules yet. Add the first rule from the official source.', 'Nog geen regels. Voeg de eerste regel uit de officiële bron toe.', 'Noch keine Regeln. Erste Regel aus der amtlichen Quelle hinzufügen.', 'Aucune règle. Ajoutez la première depuis la source officielle.', 'Aún no hay reglas. Añade la primera desde la fuente oficial.', 'Brak reguł. Dodaj pierwszą z oficjalnego źródła.'],
  fx_section: ['Cursuri de schimb', 'Exchange rates', 'Wisselkoersen', 'Wechselkurse', 'Taux de change', 'Tipos de cambio', 'Kursy walut'],
  fx_hint: ['Curs valabil de la o dată. Conversia nu folosește niciodată un curs inventat.', 'Rate valid from a date. Conversion never uses an invented rate.', 'Koers geldig vanaf een datum. Omrekening gebruikt nooit een verzonnen koers.', 'Kurs gültig ab einem Datum. Die Umrechnung nutzt nie einen erfundenen Kurs.', 'Taux valable à une date. La conversion n’utilise jamais un taux inventé.', 'Tipo vigente desde una fecha. La conversión nunca usa un tipo inventado.', 'Kurs obowiązujący od daty. Przeliczenie nigdy nie używa wymyślonego kursu.'],
  base: ['Din', 'From', 'Van', 'Von', 'De', 'De', 'Z'],
  quote_currency: ['În', 'To', 'Naar', 'In', 'Vers', 'A', 'Na'],
  fx_rate: ['Curs', 'Rate', 'Koers', 'Kurs', 'Taux', 'Tipo', 'Kurs'],
  fx_check: ['Verifică o conversie', 'Check a conversion', 'Controleer een omrekening', 'Umrechnung prüfen', 'Vérifier une conversion', 'Comprobar una conversión', 'Sprawdź przeliczenie'],
  amount: ['Sumă', 'Amount', 'Bedrag', 'Betrag', 'Montant', 'Importe', 'Kwota'],
  converted: ['Rezultat', 'Converted', 'Omgerekend', 'Umgerechnet', 'Converti', 'Convertido', 'Przeliczono'],
  toll_section: ['Tarife de drum', 'Road tolls', 'Weghffingen', 'Straßenmaut', 'Péages routiers', 'Peajes', 'Opłaty drogowe'],
  toll_hint: ['Tarifele se transcriu exclusiv din sursa oficială, cu link și dată de valabilitate. Fără tarif, estimarea rămâne indisponibilă — nu se presupune zero.', 'Tariffs are transcribed only from the official source, with a link and validity date. Without a tariff the estimate stays unavailable — zero is never assumed.', 'Tarieven worden alleen uit de officiële bron overgenomen, met link en geldigheidsdatum. Zonder tarief blijft de schatting onbeschikbaar — nul wordt nooit aangenomen.', 'Tarife werden ausschließlich aus der amtlichen Quelle übernommen, mit Link und Gültigkeitsdatum. Ohne Tarif bleibt die Schätzung nicht verfügbar — null wird nie angenommen.', 'Les tarifs sont repris uniquement de la source officielle, avec lien et date de validité. Sans tarif, l’estimation reste indisponible — zéro n’est jamais supposé.', 'Las tarifas se transcriben solo de la fuente oficial, con enlace y fecha de vigencia. Sin tarifa, la estimación queda no disponible: nunca se supone cero.', 'Taryfy są przepisywane wyłącznie z oficjalnego źródła, z linkiem i datą ważności. Bez taryfy szacunek pozostaje niedostępny — nigdy nie przyjmuje się zera.'],
  system: ['Sistem', 'System', 'Systeem', 'System', 'Système', 'Sistema', 'System'],
  basis: ['Bază de calcul', 'Charging basis', 'Heffingsbasis', 'Berechnungsbasis', 'Base de calcul', 'Base de cálculo', 'Podstawa naliczania'],
  basis_distance: ['Distanță', 'Distance', 'Afstand', 'Entfernung', 'Distance', 'Distancia', 'Dystans'],
  basis_time: ['Timp', 'Time', 'Tijd', 'Zeit', 'Temps', 'Tiempo', 'Czas'],
  basis_fixed: ['Fix', 'Fixed', 'Vast', 'Pauschal', 'Fixe', 'Fijo', 'Stała'],
  basis_mixed: ['Mixt', 'Mixed', 'Gemengd', 'Gemischt', 'Mixte', 'Mixto', 'Mieszana'],
  basis_distance_time: ['Distanță + timp', 'Distance + time', 'Afstand + tijd', 'Entfernung + Zeit', 'Distance + temps', 'Distancia + tiempo', 'Dystans + czas'],
  basis_network: ['Concesiune de rețea', 'Network concession', 'Netwerkconcessie', 'Netzkonzession', 'Concession de réseau', 'Concesión de red', 'Koncesja sieciowa'],
  basis_none: ['Fără tarif', 'No charge', 'Geen heffing', 'Keine Maut', 'Aucun péage', 'Sin peaje', 'Brak opłaty'],
  operator: ['Operator', 'Operator', 'Exploitant', 'Betreiber', 'Exploitant', 'Operador', 'Operator'],
  official_url: ['Sursa oficială (URL)', 'Official source (URL)', 'Officiële bron (URL)', 'Amtliche Quelle (URL)', 'Source officielle (URL)', 'Fuente oficial (URL)', 'Źródło oficjalne (URL)'],
  amount_per_km: ['Tarif/km', 'Rate/km', 'Tarief/km', 'Satz/km', 'Tarif/km', 'Tarifa/km', 'Stawka/km'],
  amount_per_day: ['Tarif/zi', 'Rate/day', 'Tarief/dag', 'Satz/Tag', 'Tarif/jour', 'Tarifa/día', 'Stawka/dzień'],
  fixed_amount: ['Sumă fixă', 'Fixed amount', 'Vast bedrag', 'Pauschalbetrag', 'Montant fixe', 'Importe fijo', 'Kwota stała'],
  currency: ['Valută', 'Currency', 'Valuta', 'Währung', 'Devise', 'Moneda', 'Waluta'],
  effective_from: ['Valabil de la', 'Effective from', 'Geldig vanaf', 'Gültig ab', 'Effectif du', 'Vigente desde', 'Obowiązuje od'],
  tariff_missing: ['Tarif netranscris', 'Tariff not transcribed', 'Tarief niet overgenomen', 'Tarif nicht übernommen', 'Tarif non repris', 'Tarifa no transcrita', 'Taryfa nieprzepisana'],
  check_toll: ['Estimează un traseu', 'Estimate a route', 'Schat een rit', 'Route schätzen', 'Estimer un trajet', 'Estimar un trayecto', 'Oszacuj trasę'],
  km: ['Km', 'Km', 'Km', 'Km', 'Km', 'Km', 'Km'],
  days: ['Zile', 'Days', 'Dagen', 'Tage', 'Jours', 'Días', 'Dni'],
  estimated_amount: ['Cost estimat', 'Estimated cost', 'Geschatte kosten', 'Geschätzte Kosten', 'Coût estimé', 'Coste estimado', 'Szacowany koszt'],
  unavailable: ['Indisponibil', 'Unavailable', 'Niet beschikbaar', 'Nicht verfügbar', 'Indisponible', 'No disponible', 'Niedostępne'],
  saved: ['Salvat', 'Saved', 'Opgeslagen', 'Gespeichert', 'Enregistré', 'Guardado', 'Zapisano'],
  save: ['Salvează', 'Save', 'Opslaan', 'Speichern', 'Enregistrer', 'Guardar', 'Zapisz'],
  error: ['Operațiunea nu a putut fi finalizată.', 'The operation could not be completed.', 'De bewerking kon niet worden voltooid.', 'Der Vorgang konnte nicht abgeschlossen werden.', 'L’opération n’a pas pu être effectuée.', 'La operación no se pudo completar.', 'Operacja nie mogła zostać wykonana.'],
  toll_list_hint: ['Tarifele marcate „netranscris” nu produc nicio estimare până nu sunt completate din sursa oficială.', 'Rules marked “not transcribed” produce no estimate until they are filled in from the official source.', 'Regels met “niet overgenomen” geven geen schatting tot ze uit de officiële bron zijn ingevuld.', 'Regeln mit „nicht übernommen“ liefern keine Schätzung, bis sie aus der amtlichen Quelle ergänzt sind.', 'Les règles « non repris » ne produisent aucune estimation tant qu’elles ne sont pas complétées depuis la source officielle.', 'Las reglas «no transcrita» no producen estimación hasta completarse desde la fuente oficial.', 'Reguły „nieprzepisana” nie dają szacunku, dopóki nie zostaną uzupełnione z oficjalnego źródła.'],
};

/** Quote version history on the quote page. */
export const QUOTE_VERSIONS: CompactTable = {
  qv_title: ['Versiuni de ofertă', 'Offer versions', 'Offerteversies', 'Angebotsversionen', 'Versions de l’offre', 'Versiones de la oferta', 'Wersje oferty'],
  qv_hint: ['Fiecare versiune îngheață calculul din momentul trimiterii; editarea ofertei nu rescrie istoricul.', 'Each version freezes the calculation as sent; editing the quote never rewrites history.', 'Elke versie bevriest de berekening zoals verzonden; de offerte aanpassen herschrijft de historie niet.', 'Jede Version friert die Berechnung beim Versand ein; eine Änderung überschreibt die Historie nicht.', 'Chaque version fige le calcul envoyé ; modifier l’offre ne réécrit pas l’historique.', 'Cada versión congela el cálculo enviado; editar la oferta no reescribe el historial.', 'Każda wersja zamraża kalkulację z chwili wysłania; edycja oferty nie przepisuje historii.'],
  qv_new: ['Versiune nouă', 'New version', 'Nieuwe versie', 'Neue Version', 'Nouvelle version', 'Nueva versión', 'Nowa wersja'],
  qv_save: ['Generează oferta', 'Generate offer', 'Offerte genereren', 'Angebot erzeugen', 'Générer l’offre', 'Generar oferta', 'Wygeneruj ofertę'],
  qv_update: ['Salvează modificările', 'Save changes', 'Wijzigingen opslaan', 'Änderungen speichern', 'Enregistrer les modifications', 'Guardar cambios', 'Zapisz zmiany'],
  qv_updated: ['Oferta actualizată', 'Offer updated', 'Offerte bijgewerkt', 'Angebot aktualisiert', 'Offre mise à jour', 'Oferta actualizada', 'Oferta zaktualizowana'],
  qv_version: ['Versiune', 'Version', 'Versie', 'Version', 'Version', 'Versión', 'Wersja'],
  qv_total: ['Total', 'Total', 'Totaal', 'Gesamt', 'Total', 'Total', 'Razem'],
  qv_currency: ['Valută', 'Currency', 'Valuta', 'Währung', 'Devise', 'Moneda', 'Waluta'],
  qv_valid_until: ['Valabilă până la', 'Valid until', 'Geldig tot', 'Gültig bis', 'Valable jusqu’au', 'Válida hasta', 'Ważna do'],
  qv_terms: ['Condiții', 'Terms', 'Voorwaarden', 'Bedingungen', 'Conditions', 'Condiciones', 'Warunki'],
  qv_status: ['Status', 'Status', 'Status', 'Status', 'Statut', 'Estado', 'Status'],
  qv_created_by: ['Creată de', 'Created by', 'Aangemaakt door', 'Erstellt von', 'Créée par', 'Creada por', 'Utworzona przez'],
  qv_created_at: ['Data', 'Date', 'Datum', 'Datum', 'Date', 'Fecha', 'Data'],
  qv_accept: ['Acceptă', 'Accept', 'Accepteren', 'Annehmen', 'Accepter', 'Aceptar', 'Akceptuj'],
  qv_pdf: ['PDF', 'PDF', 'PDF', 'PDF', 'PDF', 'PDF', 'PDF'],
  qv_draft: ['Ciornă', 'Draft', 'Concept', 'Entwurf', 'Brouillon', 'Borrador', 'Projekt'],
  qv_accepted_status: ['Acceptată', 'Accepted', 'Geaccepteerd', 'Angenommen', 'Acceptée', 'Aceptada', 'Zaakceptowana'],
  qv_superseded: ['Înlocuită', 'Superseded', 'Vervangen', 'Ersetzt', 'Remplacée', 'Reemplazada', 'Zastąpiona'],
  qv_empty: ['Nicio versiune încă. Creează prima versiune pentru a trimite oferta clientului.', 'No version yet. Create the first version to send the offer to the client.', 'Nog geen versie. Maak de eerste versie om de offerte te versturen.', 'Noch keine Version. Erste Version erstellen, um das Angebot zu senden.', 'Aucune version. Créez la première pour envoyer l’offre au client.', 'Aún no hay versión. Crea la primera para enviar la oferta al cliente.', 'Brak wersji. Utwórz pierwszą, aby wysłać ofertę klientowi.'],
  qv_created: ['Versiune creată', 'Version created', 'Versie aangemaakt', 'Version erstellt', 'Version créée', 'Versión creada', 'Wersja utworzona'],
  qv_accept_done: ['Versiune acceptată', 'Version accepted', 'Versie geaccepteerd', 'Version angenommen', 'Version acceptée', 'Versión aceptada', 'Wersja zaakceptowana'],
  qv_error: ['Versiunea nu a putut fi salvată.', 'The version could not be saved.', 'De versie kon niet worden opgeslagen.', 'Die Version konnte nicht gespeichert werden.', 'La version n’a pas pu être enregistrée.', 'No se pudo guardar la versión.', 'Nie udało się zapisać wersji.'],
  qv_amount: ['Valoare ofertă', 'Offer amount', 'Offertebedrag', 'Angebotsbetrag', 'Montant de l’offre', 'Importe de la oferta', 'Kwota oferty'],
  qv_calc: ['Calculează cu serverul', 'Calculate on server', 'Berekenen op server', 'Auf Server berechnen', 'Calculer sur le serveur', 'Calcular en el servidor', 'Oblicz na serwerze'],
  qv_calc_hint: ['Prețul vine din motorul de tarifare și din regulile valabile astăzi; browserul nu calculează nimic.', 'The price comes from the pricing engine and today’s rules; the browser calculates nothing.', 'De prijs komt van de prijsmotor en de huidige regels; de browser berekent niets.', 'Der Preis kommt aus der Preis-Engine und den heutigen Regeln; der Browser rechnet nichts.', 'Le prix vient du moteur de tarification et des règles du jour ; le navigateur ne calcule rien.', 'El precio viene del motor de tarifas y de las reglas vigentes; el navegador no calcula nada.', 'Cena pochodzi z silnika wyceny i dzisiejszych zasad; przeglądarka nic nie liczy.'],
  qv_vat_country: ['Țară TVA', 'VAT country', 'BTW-land', 'MwSt.-Land', 'Pays TVA', 'País de IVA', 'Kraj VAT'],
  qv_vat_unknown: ['TVA de stabilit', 'VAT to be determined', 'BTW nog te bepalen', 'MwSt. festzulegen', 'TVA à déterminer', 'IVA por determinar', 'VAT do ustalenia'],
  qv_vat_standard: ['TVA aplicat', 'VAT applied', 'BTW toegepast', 'MwSt. angewendet', 'TVA appliquée', 'IVA aplicado', 'VAT zastosowany'],
  qv_server_price: ['Preț calculat de server', 'Price calculated by server', 'Prijs berekend door server', 'Preis vom Server berechnet', 'Prix calculé par le serveur', 'Precio calculado por el servidor', 'Cena obliczona przez serwer'],
  qv_client_estimate: ['Estimare orientativă client', 'Client estimate', 'Schatting van de klant', 'Kundenschätzung', 'Estimation du client', 'Estimación del cliente', 'Szacunek klienta'],
  qv_calc_no_distance: ['Lipsește distanța pentru calcul.', 'The distance is missing.', 'De afstand ontbreekt.', 'Die Entfernung fehlt.', 'La distance manque.', 'Falta la distancia.', 'Brak odległości.'],
  qv_rules_version: ['Versiune reguli', 'Rules version', 'Regelversie', 'Regelversion', 'Version des règles', 'Versión de reglas', 'Wersja zasad'],
  qv_calc_required: ['Calculează mai întâi prețul pe server; versiunea oficială pornește dintr-un calcul.', 'Calculate the price on the server first; an official version starts from a calculation.', 'Bereken eerst de prijs op de server; een officiële versie start vanuit een berekening.', 'Berechnen Sie zuerst den Preis auf dem Server; eine offizielle Version beginnt mit einer Berechnung.', 'Calculez d’abord le prix sur le serveur ; une version officielle part d’un calcul.', 'Calcula primero el precio en el servidor; una versión oficial parte de un cálculo.', 'Najpierw oblicz cenę na serwerze; oficjalna wersja zaczyna się od kalkulacji.'],
  qv_adjust_reason: ['Motiv ajustare manuală (obligatoriu)', 'Reason for the manual adjustment (required)', 'Reden van handmatige aanpassing (verplicht)', 'Grund der manuellen Anpassung (Pflicht)', 'Motif de l’ajustement manuel (obligatoire)', 'Motivo del ajuste manual (obligatorio)', 'Powód ręcznej korekty (wymagany)'],
  qv_adjust_hint: ['Valoarea introdusă diferă de prețul calculat; ajustarea se înregistrează în snapshot cu utilizator și dată.', 'The amount differs from the calculated price; the adjustment is recorded in the snapshot with user and date.', 'Het bedrag wijkt af van de berekende prijs; de aanpassing wordt met gebruiker en datum in de snapshot vastgelegd.', 'Der Betrag weicht vom berechneten Preis ab; die Anpassung wird mit Benutzer und Datum im Snapshot festgehalten.', 'Le montant diffère du prix calculé ; l’ajustement est enregistré dans le snapshot avec utilisateur et date.', 'El importe difiere del precio calculado; el ajuste se registra en el snapshot con usuario y fecha.', 'Kwota różni się od obliczonej ceny; korekta jest zapisywana w snapshocie z użytkownikiem i datą.'],
};

/** Readable fallback for an identifier that has no translation yet. */
export function humanizeKey(key: string): string {
  const cleaned = String(key || '')
    .replace(/^driver\./, '')
    .replace(/[._/]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : '—';
}

/**
 * Returns a translator for one compact table. The language index is resolved
 * from i18next, so changing the interface language re-renders these labels.
 */
export function useCompactT(table: CompactTable) {
  const { i18n } = useTranslation();
  const lang = (i18n.language || 'ro').substring(0, 2).toLowerCase();
  const index = Math.max(0, LANGS.indexOf(lang as any));
  return useCallback(
    (key: string, fallback?: string): string => {
      const row = table[key];
      if (row) return row[index] || row[1] || fallback || humanizeKey(key);
      return fallback || humanizeKey(key);
    },
    [table, index],
  );
}

/** Translates a `missingFields` array into one readable list. */
export function translateMissing(
  t: (key: string, fallback?: string) => string,
  fields: string[] | null | undefined,
  empty = '—',
): string {
  if (!fields || fields.length === 0) return empty;
  return Array.from(new Set(fields))
    .map((f) => t(String(f).replace(/^driver\./, '')))
    .join(', ');
}

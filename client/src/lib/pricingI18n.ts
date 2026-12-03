// Engine labels for the Pricing Engine and the Cost Engine, in the seven
// languages used across HapCargo: [ro, en, nl, de, fr, es, pl].
// One row per key. Keys are the stable identifiers the server returns in
// `breakdown[].key`, `warnings[]`, `lines[].key` and `floorApplied`.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

const LANGS = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;
type Lang = (typeof LANGS)[number];
type CompactRow = [string, string, string, string, string, string, string];

export const PRICING_I18N: Record<string, CompactRow> = {
  // Transport modes
  mode_ftl: ['Camion complet', 'Full truck load', 'Volledige vrachtwagen', 'Komplettladung', 'Camion complet', 'Camión completo', 'Pełna ciężarówka'],
  mode_groupage: ['Grupaj', 'Groupage', 'Groepage', 'Sammelgut', 'Groupage', 'Grupaje', 'Grupowanie'],
  mode_express: ['Express', 'Express', 'Express', 'Express', 'Express', 'Exprés', 'Ekspres'],

  // Price components (additive lines)
  line_transport: ['Transport', 'Transport', 'Transport', 'Transport', 'Transport', 'Transporte', 'Transport'],
  line_weight_surcharge: ['Supliment greutate', 'Weight surcharge', 'Gewichtstoeslag', 'Gewichtszuschlag', 'Supplément poids', 'Suplemento por peso', 'Dopłata za wagę'],
  line_fuel_surcharge: ['Supliment combustibil', 'Fuel surcharge', 'Brandstoftoeslag', 'Kraftstoffzuschlag', 'Supplément carburant', 'Suplemento de combustible', 'Dopłata paliwowa'],
  line_handling: ['Manipulare', 'Handling', 'Afhandeling', 'Abwicklung', 'Manutention', 'Manipulación', 'Obsługa'],
  line_adr: ['ADR', 'ADR', 'ADR', 'ADR', 'ADR', 'ADR', 'ADR'],
  line_frigo: ['Transport frigorific', 'Refrigerated transport', 'Koeltransport', 'Kühltransport', 'Transport frigorifique', 'Transporte frigorífico', 'Transport chłodniczy'],
  line_urgent: ['Transport urgent', 'Urgent transport', 'Spoedtransport', 'Express-Transport', 'Transport urgent', 'Transporte urgente', 'Transport pilny'],
  line_tail_lift: ['Platformă hidraulică', 'Tail lift', 'Laadklep', 'Ladebordwand', 'Hayon', 'Trampilla', 'Winda załadunkowa'],
  line_night: ['Transport nocturn', 'Night transport', 'Nachtvervoer', 'Nachtfahrt', 'Transport de nuit', 'Transporte nocturno', 'Transport nocny'],
  line_weekend: ['Transport weekend', 'Weekend transport', 'Weekendvervoer', 'Wochenendtransport', 'Transport le week-end', 'Transporte de fin de semana', 'Transport weekendowy'],
  line_holiday: ['Transport în sărbători', 'Holiday transport', 'Feestdagvervoer', 'Feiertagstransport', 'Transport les jours fériés', 'Transporte en festivos', 'Transport świąteczny'],
  line_margin: ['Marjă', 'Margin', 'Marge', 'Marge', 'Marge', 'Margen', 'Marża'],
  line_floor_min_trip_price: ['Prag preț minim cursă', 'Minimum trip price floor', 'Minimum ritprijs', 'Mindestpreis pro Fahrt', 'Prix minimum par course', 'Precio mínimo por viaje', 'Minimalna cena kursu'],
  line_floor_min_price_per_km: ['Prag preț minim €/km', 'Minimum €/km floor', 'Minimum €/km', 'Mindestpreis €/km', 'Minimum €/km', 'Mínimo €/km', 'Minimum €/km'],
  line_floor_cost_floor: ['Prag cost flotă', 'Fleet cost floor', 'Kostenvloer vloot', 'Kostenuntergrenze Flotte', 'Plancher de coût flotte', 'Suelo de coste de flota', 'Minimalny koszt floty'],

  // Cost Engine lines
  line_vehicle: ['Vehicul', 'Vehicle', 'Voertuig', 'Fahrzeug', 'Véhicule', 'Vehículo', 'Pojazd'],
  line_fuel: ['Combustibil', 'Fuel', 'Brandstof', 'Kraftstoff', 'Carburant', 'Combustible', 'Paliwo'],
  line_maintenance: ['Mentenanță', 'Maintenance', 'Onderhoud', 'Wartung', 'Entretien', 'Mantenimiento', 'Serwis'],
  line_fixed: ['Costuri fixe', 'Fixed costs', 'Vaste kosten', 'Fixkosten', 'Coûts fixes', 'Costes fijos', 'Koszty stałe'],
  line_tolls: ['Taxe de drum', 'Tolls', 'Tolheffingen', 'Maut', 'Péages', 'Peajes', 'Opłaty drogowe'],
  line_driver: ['Șofer', 'Driver', 'Chauffeur', 'Fahrer', 'Chauffeur', 'Conductor', 'Kierowca'],
  line_trailer_variable: ['Remorcă — cost variabil', 'Trailer — variable cost', 'Oplegger — variabele kosten', 'Auflieger — variable Kosten', 'Remorque — coût variable', 'Remolque — coste variable', 'Naczepa — koszt zmienny'],
  line_trailer_fixed: ['Remorcă — cost fix', 'Trailer — fixed cost', 'Oplegger — vaste kosten', 'Auflieger — Fixkosten', 'Remorque — coût fixe', 'Remolque — coste fijo', 'Naczepa — koszt stały'],
  line_trailer_fridge: ['Remorcă — agregat frigorific', 'Trailer — refrigeration unit', 'Oplegger — koelunit', 'Auflieger — Kühlaggregat', 'Remorque — groupe frigorifique', 'Remolque — equipo frigorífico', 'Naczepa — agregat chłodniczy'],
  line_overhead: ['Overhead alocat', 'Allocated overhead', 'Toegerekende overhead', 'Umlagekosten', 'Frais généraux alloués', 'Gastos generales asignados', 'Koszty ogólne alokowane'],

  // Cost quality
  cost_quality_complete: ['Cost complet', 'Complete cost', 'Volledige kosten', 'Vollständige Kosten', 'Coût complet', 'Coste completo', 'Koszt kompletny'],
  cost_quality_partial: ['Cost parțial — lipsesc date', 'Partial cost — missing data', 'Gedeeltelijke kosten — gegevens ontbreken', 'Teilkosten — Daten fehlen', 'Coût partiel — données manquantes', 'Coste parcial: faltan datos', 'Koszt częściowy — brak danych'],
  cost_quality_unavailable: ['Cost indisponibil', 'Cost unavailable', 'Kosten niet beschikbaar', 'Kosten nicht verfügbar', 'Coût indisponible', 'Coste no disponible', 'Koszt niedostępny'],

  // Warnings returned by the engine
  warn_transport_mode_inferred: ['Tipul de transport a fost dedus din numărul de paleți. Selectați FTL, grupaj sau express.', 'The transport type was inferred from the pallet count. Select FTL, groupage or express.', 'Het transporttype is afgeleid van het aantal pallets. Kies FTL, groepage of express.', 'Der Transporttyp wurde aus der Palettenzahl abgeleitet. Wählen Sie FTL, Sammelgut oder Express.', 'Le type de transport a été déduit du nombre de palettes. Choisissez FTL, groupage ou express.', 'El tipo de transporte se dedujo del número de palés. Seleccione FTL, grupaje o exprés.', 'Typ transportu wywnioskowano z liczby palet. Wybierz FTL, grupowanie lub ekspres.'],
  warn_margin_capped: ['Marja solicitată {requested}% depășește maximul de {max}%. S-a aplicat {applied}%.', 'The requested margin {requested}% exceeds the {max}% maximum. {applied}% was applied.', 'De gevraagde marge {requested}% overschrijdt het maximum van {max}%. {applied}% is toegepast.', 'Die angeforderte Marge von {requested}% überschreitet das Maximum von {max}%. Angewendet wurden {applied}%.', 'La marge demandée de {requested}% dépasse le maximum de {max}%. {applied}% a été appliqué.', 'El margen solicitado del {requested}% supera el máximo del {max}%. Se aplicó el {applied}%.', 'Żądana marża {requested}% przekracza maksimum {max}%. Zastosowano {applied}%.'],
  warn_no_fleet_cost_rate: ['Niciun camion nu are un cost €/km configurat; prețul se bazează doar pe tarif.', 'No truck has a configured €/km cost; the price relies on the tariff only.', 'Geen vrachtwagen heeft een ingestelde €/km-kost; de prijs is alleen op het tarief gebaseerd.', 'Kein Lkw hat Kosten pro km konfiguriert; der Preis basiert nur auf dem Tarif.', 'Aucun camion n’a de coût au km configuré ; le prix repose uniquement sur le tarif.', 'Ningún camión tiene un coste €/km configurado; el precio se basa solo en la tarifa.', 'Żadna ciężarówka nie ma skonfigurowanego kosztu €/km; cena opiera się tylko na taryfie.'],
};

const INDEX: Record<Lang, number> = { ro: 0, en: 1, nl: 2, de: 3, fr: 4, es: 5, pl: 6 };

function normalizeLang(value: string | undefined): Lang {
  const key = String(value || 'en').slice(0, 2).toLowerCase() as Lang;
  return LANGS.includes(key) ? key : 'en';
}

/** Translate an engine key, with optional {placeholders}. */
export function pricingLabel(key: string, lang: string | undefined, vars?: Record<string, string | number>): string {
  const row = PRICING_I18N[key];
  if (!row) return key;
  let text = row[INDEX[normalizeLang(lang)]];
  for (const [name, value] of Object.entries(vars || {})) {
    text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

/** React helper: translates engine keys in the current interface language. */
export function usePricingLabel() {
  const { i18n } = useTranslation();
  return useCallback(
    (key: string, vars?: Record<string, string | number>) => pricingLabel(key, i18n.language, vars),
    [i18n.language],
  );
}

// Compact 7-language table for the quick price calculator on the Orders page.
// Same shape as financeExtraI18n: one row per key, [ro, en, nl, de, fr, es, pl].
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

const LANGS = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;

type CompactRow = [string, string, string, string, string, string, string];

export const QUICK_CALC: Record<string, CompactRow> = {
  quick_calc: ['Calculator rapid', 'Quick calculator', 'Snelle rekenmachine', 'Schnellrechner', 'Calculateur rapide', 'Calculadora rápida', 'Szybki kalkulator'],
  title: ['Calculator rapid de preț', 'Quick price calculator', 'Snelle prijscalculator', 'Schneller Preisrechner', 'Calculateur de prix rapide', 'Calculadora rápida de precio', 'Szybki kalkulator ceny'],
  hint: [
    'Estimează costul intern și prețul pentru client din datele reale din TMS, fără să creezi comanda.',
    'Estimates the internal cost and the client price from the real TMS data, without creating the order.',
    'Schat de interne kosten en de klantprijs op basis van de echte TMS-gegevens, zonder de order aan te maken.',
    'Schätzt die internen Kosten und den Kundenpreis aus den echten TMS-Daten, ohne den Auftrag anzulegen.',
    'Estime le coût interne et le prix client à partir des données TMS réelles, sans créer la commande.',
    'Estima el coste interno y el precio del cliente con los datos reales del TMS, sin crear el pedido.',
    'Szacuje koszt wewnętrzny i cenę dla klienta z rzeczywistych danych TMS, bez tworzenia zamówienia.',
  ],
  pickup: ['Preluare', 'Pickup', 'Ophalen', 'Abholung', 'Enlèvement', 'Recogida', 'Załadunek'],
  delivery: ['Livrare', 'Delivery', 'Levering', 'Lieferung', 'Livraison', 'Entrega', 'Dostawa'],
  weight: ['Greutate (kg)', 'Weight (kg)', 'Gewicht (kg)', 'Gewicht (kg)', 'Poids (kg)', 'Peso (kg)', 'Waga (kg)'],
  margin: ['Marjă de profit (%)', 'Profit margin (%)', 'Winstmarge (%)', 'Gewinnmarge (%)', 'Marge bénéficiaire (%)', 'Margen de beneficio (%)', 'Marża zysku (%)'],
  margin_hint: ['din tarifele configurate', 'from the configured tariffs', 'uit de ingestelde tarieven', 'aus den konfigurierten Tarifen', 'd’après les tarifs configurés', 'según las tarifas configuradas', 'z skonfigurowanych taryf'],
  margin_effective: ['Marjă aplicată', 'Applied margin', 'Toegepaste marge', 'Angewandte Marge', 'Marge appliquée', 'Margen aplicado', 'Zastosowana marża'],
  toll_manual: ['Taxe rutiere (€)', 'Road tolls (€)', 'Tolheffingen (€)', 'Maut (€)', 'Péages (€)', 'Peajes (€)', 'Opłaty drogowe (€)'],
  toll_manual_hint: ['opțional, dacă rutarea nu le returnează', 'optional, if routing does not return them', 'optioneel, als de routering ze niet geeft', 'optional, wenn die Routenplanung sie nicht liefert', 'facultatif, si le routage ne les fournit pas', 'opcional, si el enrutado no los devuelve', 'opcjonalnie, jeśli trasowanie ich nie zwraca'],
  basis: ['Bază de calcul', 'Pricing basis', 'Prijsbasis', 'Preisbasis', 'Base de calcul', 'Base de cálculo', 'Podstawa wyceny'],
  break_even: ['Prag de rentabilitate', 'Break-even price', 'Break-evenprijs', 'Break-even-Preis', 'Prix d’équilibre', 'Precio de equilibrio', 'Cena progu rentowności'],
  basis_cost: ['Preț din cost intern + marjă', 'Price from internal cost + margin', 'Prijs uit interne kost + marge', 'Preis aus internen Kosten + Marge', 'Prix à partir du coût interne + marge', 'Precio desde coste interno + margen', 'Cena z kosztu wewnętrznego + marża'],
  basis_tariff: ['Preț din tarife (cost incomplet)', 'Price from tariffs (cost incomplete)', 'Prijs uit tarieven (kost onvolledig)', 'Preis aus Tarifen (Kosten unvollständig)', 'Prix d’après les tarifs (coût incomplet)', 'Precio según tarifas (coste incompleto)', 'Cena z taryf (koszt niekompletny)'],
  distance_manual: ['Distanță manuală (km)', 'Manual distance (km)', 'Handmatige afstand (km)', 'Manuelle Distanz (km)', 'Distance manuelle (km)', 'Distancia manual (km)', 'Dystans ręczny (km)'],
  distance_manual_hint: ['opțional, dacă nu folosești rutarea', 'optional, if you skip routing', 'optioneel, als je routing overslaat', 'optional, wenn keine Route berechnet wird', 'facultatif, sans calcul d’itinéraire', 'opcional, si no usas el cálculo de ruta', 'opcjonalnie, bez wyznaczania trasy'],
  pallets: ['Paleți', 'Pallets', 'Pallets', 'Paletten', 'Palettes', 'Palés', 'Palety'],
  urgent: ['Urgent', 'Urgent', 'Spoed', 'Express', 'Urgent', 'Urgente', 'Pilne'],
  truck: ['Camion pentru cost', 'Truck for cost', 'Vrachtwagen voor kosten', 'Lkw für Kosten', 'Camion pour le coût', 'Camión para el coste', 'Ciężarówka do kosztu'],
  truck_none: ['Fără camion (cost incomplet)', 'No truck (incomplete cost)', 'Geen vrachtwagen (kosten onvolledig)', 'Kein Lkw (Kosten unvollständig)', 'Sans camion (coût incomplet)', 'Sin camión (coste incompleto)', 'Bez ciężarówki (koszt niepełny)'],
  calculate: ['Calculează', 'Calculate', 'Berekenen', 'Berechnen', 'Calculer', 'Calcular', 'Oblicz'],
  calculating: ['Se calculează…', 'Calculating…', 'Berekenen…', 'Wird berechnet…', 'Calcul en cours…', 'Calculando…', 'Obliczanie…'],
  distance: ['Distanță', 'Distance', 'Afstand', 'Entfernung', 'Distance', 'Distancia', 'Dystans'],
  duration: ['Durată', 'Duration', 'Duur', 'Dauer', 'Durée', 'Duración', 'Czas'],
  tolls: ['Taxe de drum', 'Tolls', 'Weghffingen', 'Maut', 'Péages', 'Peajes', 'Opłaty drogowe'],
  internal: ['Cost intern (model TMS)', 'Internal cost (TMS model)', 'Interne kosten (TMS-model)', 'Interne Kosten (TMS-Modell)', 'Coût interne (modèle TMS)', 'Coste interno (modelo TMS)', 'Koszt wewnętrzny (model TMS)'],
  fuel: ['Combustibil', 'Fuel', 'Brandstof', 'Kraftstoff', 'Carburant', 'Combustible', 'Paliwo'],
  vehicle: ['Vehicul (mentenanță + fixe)', 'Vehicle (maintenance + fixed)', 'Voertuig (onderhoud + vast)', 'Fahrzeug (Wartung + fix)', 'Véhicule (entretien + fixe)', 'Vehículo (mantenimiento + fijo)', 'Pojazd (serwis + stałe)'],
  driver: ['Șofer', 'Driver', 'Chauffeur', 'Fahrer', 'Chauffeur', 'Conductor', 'Kierowca'],
  total: ['Cost total', 'Total cost', 'Totale kosten', 'Gesamtkosten', 'Coût total', 'Coste total', 'Koszt całkowity'],
  partial_total: ['Cost parțial', 'Partial cost', 'Gedeeltelijke kosten', 'Teilkosten', 'Coût partiel', 'Coste parcial', 'Koszt częściowy'],
  included: ['inclus în tarif', 'included in rate', 'inbegrepen in tarief', 'im Tarif enthalten', 'inclus dans le tarif', 'incluido en la tarifa', 'w stawce'],
  incomplete: ['Cost incomplet — lipsesc date reale:', 'Incomplete cost — real data missing:', 'Kosten onvolledig — echte gegevens ontbreken:', 'Kosten unvollständig — echte Daten fehlen:', 'Coût incomplet — données réelles manquantes :', 'Coste incompleto: faltan datos reales:', 'Koszt niepełny — brakuje rzeczywistych danych:'],
  client_price: ['Preț client', 'Client price', 'Klantprijs', 'Kundenpreis', 'Prix client', 'Precio cliente', 'Cena dla klienta'],
  range: ['Interval estimat', 'Estimated range', 'Geschatte bandbreedte', 'Geschätzte Spanne', 'Fourchette estimée', 'Rango estimado', 'Szacowany zakres'],
  recommended: ['Preț recomandat', 'Recommended price', 'Aanbevolen prijs', 'Empfohlener Preis', 'Prix recommandé', 'Precio recomendado', 'Cena zalecana'],
  create_order: ['Creează comandă cu aceste date', 'Create order with these data', 'Order aanmaken met deze gegevens', 'Auftrag mit diesen Daten anlegen', 'Créer la commande avec ces données', 'Crear pedido con estos datos', 'Utwórz zamówienie z tymi danymi'],
  close: ['Închide', 'Close', 'Sluiten', 'Schließen', 'Fermer', 'Cerrar', 'Zamknij'],
  err_addresses: ['Introduceți adresele de preluare și livrare.', 'Enter the pickup and delivery addresses.', 'Voer de ophaal- en afleveradressen in.', 'Abhol- und Lieferadresse eingeben.', 'Saisissez les adresses d’enlèvement et de livraison.', 'Introduzca las direcciones de recogida y entrega.', 'Podaj adresy załadunku i dostawy.'],
  err_calc: ['Calculul nu a putut fi finalizat. Verificați adresele și încercați din nou.', 'The calculation could not be completed. Check the addresses and try again.', 'De berekening kon niet worden voltooid. Controleer de adressen en probeer opnieuw.', 'Die Berechnung konnte nicht abgeschlossen werden. Prüfen Sie die Adressen und versuchen Sie es erneut.', 'Le calcul n’a pas pu être terminé. Vérifiez les adresses et réessayez.', 'No se pudo completar el cálculo. Revise las direcciones e inténtelo de nuevo.', 'Nie udało się dokończyć obliczeń. Sprawdź adresy i spróbuj ponownie.'],
  no_price: ['Prețul client nu a putut fi calculat din tarifele configurate.', 'The client price could not be calculated from the configured tariffs.', 'De klantprijs kon niet worden berekend uit de ingestelde tarieven.', 'Der Kundenpreis konnte aus den konfigurierten Tarifen nicht berechnet werden.', 'Le prix client n’a pas pu être calculé à partir des tarifs configurés.', 'El precio cliente no se pudo calcular con las tarifas configuradas.', 'Nie udało się obliczyć ceny dla klienta z skonfigurowanych taryf.'],
  not_available: ['Indisponibil', 'Unavailable', 'Niet beschikbaar', 'Nicht verfügbar', 'Indisponible', 'No disponible', 'Niedostępne'],
};

export function useQuickCalcT() {
  const { i18n } = useTranslation();
  const lang = (i18n.language || 'ro').substring(0, 2).toLowerCase();
  const index = Math.max(0, LANGS.indexOf(lang as (typeof LANGS)[number]));
  return useCallback(
    (key: string, fallback?: string): string => {
      const row = QUICK_CALC[key];
      if (row) return row[index] || row[1] || fallback || key;
      return fallback || key;
    },
    [index],
  );
}

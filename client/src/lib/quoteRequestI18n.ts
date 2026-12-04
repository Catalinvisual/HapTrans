// Compact 7-language table for the manual "new quote request" form.
// Same shape as quickCalcI18n: one row per key, [ro, en, nl, de, fr, es, pl].
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

const LANGS = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;

type CompactRow = [string, string, string, string, string, string, string];

export const QUOTE_REQUEST: Record<string, CompactRow> = {
  new_quote: ['Cerere ofertă nouă', 'New quote request', 'Nieuwe offerteaanvraag', 'Neue Angebotsanfrage', 'Nouvelle demande d’offre', 'Nueva solicitud de oferta', 'Nowe zapytanie ofertowe'],
  new_quote_hint: [
    'Creează o cerere internă pentru un client care întreabă la telefon sau pe e-mail.',
    'Create an internal request for a client asking by phone or e-mail.',
    'Maak een interne aanvraag voor een klant die telefonisch of per e-mail vraagt.',
    'Erstellt eine interne Anfrage für einen Kunden, der telefonisch oder per E-Mail anfragt.',
    'Créez une demande interne pour un client qui demande par téléphone ou e-mail.',
    'Crea una solicitud interna para un cliente que pregunta por teléfono o correo.',
    'Utwórz wewnętrzne zapytanie dla klienta pytającego telefonicznie lub e-mailem.',
  ],
  client_section: ['Client', 'Client', 'Klant', 'Kunde', 'Client', 'Cliente', 'Klient'],
  company: ['Companie', 'Company', 'Bedrijf', 'Firma', 'Société', 'Empresa', 'Firma'],
  contact_person: ['Persoană de contact', 'Contact person', 'Contactpersoon', 'Ansprechpartner', 'Personne de contact', 'Persona de contacto', 'Osoba kontaktowa'],
  phone: ['Telefon', 'Phone', 'Telefoon', 'Telefon', 'Téléphone', 'Teléfono', 'Telefon'],
  email: ['E-mail', 'E-mail', 'E-mail', 'E-Mail', 'E-mail', 'Correo', 'E-mail'],
  route_section: ['Rută', 'Route', 'Route', 'Route', 'Itinéraire', 'Ruta', 'Trasa'],
  loading: ['Încărcare', 'Loading', 'Laden', 'Verladung', 'Chargement', 'Carga', 'Załadunek'],
  unloading: ['Descărcare', 'Unloading', 'Lossen', 'Entladung', 'Déchargement', 'Descarga', 'Rozładunek'],
  loading_date: ['Data încărcării', 'Loading date', 'Laaddatum', 'Ladedatum', 'Date de chargement', 'Fecha de carga', 'Data załadunku'],
  unloading_date: ['Data descărcării', 'Unloading date', 'Losdatum', 'Entladedatum', 'Date de déchargement', 'Fecha de descarga', 'Data rozładunku'],
  cargo_section: ['Marfă', 'Cargo', 'Lading', 'Ladung', 'Marchandise', 'Mercancía', 'Ładunek'],
  cargo_type: ['Tip marfă', 'Cargo type', 'Ladingtype', 'Ladungsart', 'Type de marchandise', 'Tipo de mercancía', 'Rodzaj ładunku'],
  weight: ['Greutate (kg)', 'Weight (kg)', 'Gewicht (kg)', 'Gewicht (kg)', 'Poids (kg)', 'Peso (kg)', 'Waga (kg)'],
  pallets: ['Paleți', 'Pallets', 'Pallets', 'Paletten', 'Palettes', 'Palés', 'Palety'],
  volume: ['Volum (m³)', 'Volume (m³)', 'Volume (m³)', 'Volumen (m³)', 'Volume (m³)', 'Volumen (m³)', 'Objętość (m³)'],
  urgent: ['Urgent', 'Urgent', 'Spoed', 'Express', 'Urgent', 'Urgente', 'Pilne'],
  notes: ['Observații', 'Notes', 'Opmerkingen', 'Notizen', 'Remarques', 'Observaciones', 'Uwagi'],
  distance: ['Distanță (km)', 'Distance (km)', 'Afstand (km)', 'Entfernung (km)', 'Distance (km)', 'Distancia (km)', 'Dystans (km)'],
  distance_hint: [
    'lasă gol pentru calcul automat la salvare',
    'leave empty to calculate it on save',
    'leeg laten om bij opslaan te berekenen',
    'leer lassen, wird beim Speichern berechnet',
    'laisser vide pour un calcul à l’enregistrement',
    'dejar vacío para calcularlo al guardar',
    'pozostaw puste, aby obliczyć przy zapisie',
  ],
  create: ['Creează cererea', 'Create request', 'Aanvraag aanmaken', 'Anfrage erstellen', 'Créer la demande', 'Crear solicitud', 'Utwórz zapytanie'],
  creating: ['Se creează…', 'Creating…', 'Aanmaken…', 'Wird erstellt…', 'Création…', 'Creando…', 'Tworzenie…'],
  cancel: ['Anulează', 'Cancel', 'Annuleren', 'Abbrechen', 'Annuler', 'Cancelar', 'Anuluj'],
  close: ['Închide', 'Close', 'Sluiten', 'Schließen', 'Fermer', 'Cerrar', 'Zamknij'],
  err_required: [
    'Completați compania, telefonul, e-mailul și ambele adrese.',
    'Fill in the company, phone, e-mail and both addresses.',
    'Vul bedrijf, telefoon, e-mail en beide adressen in.',
    'Firma, Telefon, E-Mail und beide Adressen ausfüllen.',
    'Remplissez la société, le téléphone, l’e-mail et les deux adresses.',
    'Complete la empresa, el teléfono, el correo y ambas direcciones.',
    'Wypełnij firmę, telefon, e-mail i oba adresy.',
  ],
  err_email: [
    'Adresa de e-mail nu este validă.',
    'The e-mail address is not valid.',
    'Het e-mailadres is niet geldig.',
    'Die E-Mail-Adresse ist ungültig.',
    'L’adresse e-mail n’est pas valide.',
    'La dirección de correo no es válida.',
    'Adres e-mail jest nieprawidłowy.',
  ],
  err_create: [
    'Cererea nu a putut fi creată. Încearcă din nou.',
    'The request could not be created. Try again.',
    'De aanvraag kon niet worden aangemaakt. Probeer opnieuw.',
    'Die Anfrage konnte nicht erstellt werden. Erneut versuchen.',
    'La demande n’a pas pu être créée. Réessayez.',
    'No se pudo crear la solicitud. Inténtalo otra vez.',
    'Nie udało się utworzyć zapytania. Spróbuj ponownie.',
  ],
  created: [
    'Cerere de ofertă creată.',
    'Quote request created.',
    'Offerteaanvraag aangemaakt.',
    'Angebotsanfrage erstellt.',
    'Demande d’offre créée.',
    'Solicitud de oferta creada.',
    'Zapytanie ofertowe utworzone.',
  ],
};

export function useQuoteRequestT() {
  const { i18n } = useTranslation();
  const lang = (i18n.language || 'ro').substring(0, 2).toLowerCase();
  const index = Math.max(0, LANGS.indexOf(lang as (typeof LANGS)[number]));
  return useCallback(
    (key: string, fallback?: string): string => {
      const row = QUOTE_REQUEST[key];
      if (row) return row[index] || row[1] || fallback || key;
      return fallback || key;
    },
    [index],
  );
}

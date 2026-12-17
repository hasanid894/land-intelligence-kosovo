/**
 * Parcels on the map (HARTA.md, Screen 2).
 *
 * Shows the ranked search results as pins coloured by eligibility status.
 * Tapping a pin shows the parcel name, status, score and price; tapping that
 * label opens the parcel analysis (eligible and needs-verification parcels).
 *
 * Coordinates are synthetic (supabase/migrations/20261217180000_*): each demo
 * parcel sits at its distance_center_km from the municipality centre.
 * Parcels without coordinates are not guessed: they are counted below the map.
 *
 * Uses react-native-maps: Apple Maps on iOS, Google Maps on Android.
 * Expo Go needs no setup; an Android APK needs a Google Maps API key.
 */

import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';
import type { RankedParcel } from '../lib/scoring/evaluate';
import { BLOCKING_REASON_LABELS, STATUS_LABELS } from '../lib/scoring/messages';
import type { EligibilityStatus } from '../lib/scoring/types';

/** Municipality centres, used when no parcel has coordinates. */
const MUNICIPALITY_CENTRES: Record<string, { latitude: number; longitude: number }> = {
  Mitrovica: { latitude: 42.8908, longitude: 20.8665 },
  Prishtina: { latitude: 42.6629, longitude: 21.1655 },
  Peja: { latitude: 42.6593, longitude: 20.2887 },
};

const KOSOVO_CENTRE = { latitude: 42.6, longitude: 20.9 };

/** Pin colours: green = eligible, orange = needs verification, red = not a match. */
const PIN_COLORS: Record<EligibilityStatus, string> = {
  eligible: 'green',
  needs_verification: 'orange',
  ineligible: 'red',
};

type Props = {
  rankedParcels: RankedParcel[];
  /** Municipality of the search, used to centre an empty map. */
  location: string;
  /** Opens the analysis of an eligible or needs-verification parcel. */
  onOpenAnalysis: (parcelId: string) => void;
};

/** A parcel with known coordinates; null coordinates are never guessed. */
function hasCoordinates({ parcel }: RankedParcel): boolean {
  return typeof parcel.latitude === 'number' && typeof parcel.longitude === 'number';
}

/** A region that shows every located parcel, with a margin. */
function regionFor(parcels: RankedParcel[], location: string): Region {
  if (parcels.length === 0) {
    const centre = MUNICIPALITY_CENTRES[location] ?? KOSOVO_CENTRE;
    return { ...centre, latitudeDelta: 0.15, longitudeDelta: 0.15 };
  }
  const latitudes = parcels.map((item) => item.parcel.latitude as number);
  const longitudes = parcels.map((item) => item.parcel.longitude as number);
  const [minLat, maxLat] = [Math.min(...latitudes), Math.max(...latitudes)];
  const [minLon, maxLon] = [Math.min(...longitudes), Math.max(...longitudes)];
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.6, 0.04),
    longitudeDelta: Math.max((maxLon - minLon) * 1.6, 0.04),
  };
}

function describe({ parcel, result }: RankedParcel): string {
  const price = `€${parcel.price_eur.toLocaleString()} · ${parcel.area_m2.toLocaleString()} m²`;
  if (result.status === 'ineligible') {
    return `${STATUS_LABELS.ineligible}: ${BLOCKING_REASON_LABELS[result.blockingReasons[0]]}`;
  }
  return `${STATUS_LABELS[result.status]} · ${result.score}/100 · ${price} · Tap to open analysis`;
}

export default function ParcelMap({ rankedParcels, location, onOpenAnalysis }: Props) {
  const located = rankedParcels.filter(hasCoordinates);
  const withoutLocation = rankedParcels.length - located.length;
  const region = regionFor(located, location);

  return (
    <View style={styles.container}>
      <MapView
        // A new search (municipality or result set) recentres the map.
        key={`${location}-${located.map((item) => item.parcel.id).join(',')}`}
        style={styles.map}
        initialRegion={region}
        accessibilityLabel={`Map of ${located.length} parcels in ${location}`}
      >
        {located.map((item) => (
          <Marker
            key={item.parcel.id}
            coordinate={{
              latitude: item.parcel.latitude as number,
              longitude: item.parcel.longitude as number,
            }}
            pinColor={PIN_COLORS[item.result.status]}
            title={item.parcel.name}
            description={describe(item)}
            onCalloutPress={() => {
              if (item.result.status !== 'ineligible') onOpenAnalysis(item.parcel.id);
            }}
          />
        ))}
      </MapView>

      <View style={styles.legend}>
        <Legend color="#2E9E5B" label={STATUS_LABELS.eligible} />
        <Legend color="#E59A2F" label={STATUS_LABELS.needs_verification} />
        <Legend color="#D64545" label="Not a match" />
      </View>
      <Text style={styles.note}>
        {located.length} of {rankedParcels.length} parcels shown. Synthetic demo locations.
        {withoutLocation > 0
          ? ` ${withoutLocation} parcel(s) have no location data and are listed below only.`
          : ''}
      </Text>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
  },
  map: {
    height: 280,
    borderRadius: 17,
    overflow: 'hidden',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    color: '#31465C',
    fontSize: 11,
  },
  note: {
    color: '#7B8A9B',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
});

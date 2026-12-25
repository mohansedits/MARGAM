import { Ambulance, Flame, Shield, type LucideIcon } from 'lucide-react';
import type { EmergencyVehicleType } from '../../data/emergencyVehicles';
import type { SimPhase } from '../../context/SimulationContext';
import type { BadgeTone } from '../ui/Card';

/** Icon per emergency vehicle type, used in the picker and the tracking panel. */
export const VEHICLE_ICONS: Record<EmergencyVehicleType, LucideIcon> = {
  ambulance: Ambulance,
  fire: Flame,
  police: Shield,
};

/** Presentation metadata for each simulation phase. */
export const PHASE_META: Record<SimPhase, { label: string; tone: BadgeTone }> = {
  idle: { label: 'Standby', tone: 'muted' },
  emergency: { label: 'Dispatching', tone: 'warning' },
  found: { label: 'Route Ready', tone: 'secondary' },
  running: { label: 'En Route', tone: 'success' },
  paused: { label: 'Paused', tone: 'warning' },
  stopped: { label: 'Stopped', tone: 'danger' },
  arrived: { label: 'Arrived', tone: 'success' },
};

"""
Traffic Intelligence Module for MARGAM

Provides congestion estimation, traffic behavior analysis, and vehicle flow metrics
based on YOLO detection and tracking data.
"""

from __future__ import annotations

import time
import threading
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Deque, Dict, List, Optional, Tuple

# Configuration constants - made configurable for tuning
DEFAULT_CONFIG = {
    # Congestion estimation
    "congestion_smoothing_window": 30,  # frames for temporal smoothing
    "congestion_min_observations": 10,  # minimum frames before confident score
    "density_threshold_low": 0.15,      # vehicles per unit area for low congestion
    "density_threshold_moderate": 0.35,  # vehicles per unit area for moderate
    "density_threshold_high": 0.60,      # vehicles per unit area for high
    "density_threshold_severe": 0.85,    # vehicles per unit area for severe

    # Vehicle movement thresholds
    "slow_speed_threshold_px": 2.0,     # pixels per frame for "slow" movement
    "stopped_speed_threshold_px": 0.5,   # pixels per frame for "stopped"
    "movement_window": 15,               # frames to analyze for movement patterns

    # Behavior analysis
    "density_trend_window": 30,          # frames for density trend analysis
    "density_change_threshold": 0.15,    # 15% change for trend detection
    "min_observations_for_trend": 10,    # minimum frames for trend

    # Throughput / virtual line counting
    "counting_line_cooldown": 30,        # frames before same track can re-count
    "virtual_line_buffer": 10,           # pixel buffer around counting line

    # Data quality
    "max_observation_age_seconds": 300,  # max age for observations
    "min_track_length_for_flow": 10,     # minimum track length for flow analysis

    # Smoothing
    "congestion_ema_alpha": 0.3,         # EMA smoothing factor for congestion score
}

CONGESTION_CATEGORIES = [
    (0, 24, "Low"),
    (25, 49, "Moderate"),
    (50, 74, "High"),
    (75, 100, "Severe"),
]

BEHAVIOR_SIGNALS = [
    "increasing_density",
    "decreasing_density",
    "sustained_high_occupancy",
    "possible_slowdown",
    "possible_stopped_traffic",
    "throughput_increase",
    "throughput_decrease",
    "sudden_condition_change",
]


@dataclass
class TrackObservation:
    """Single frame observation for a tracked vehicle."""
    track_id: int
    class_name: str
    x: float
    y: float
    width: float
    height: float
    timestamp: float
    frame_number: int
    speed_px: float = 0.0  # pixels per frame
    displacement: float = 0.0  # total displacement from first observation


@dataclass
class FrameObservation:
    """Aggregated observations for a single frame."""
    frame_number: int
    timestamp: float
    vehicle_count: int
    counts_by_class: Dict[str, int]
    unique_count: int
    tracked_ids: List[int]
    tracks: Dict[int, TrackObservation]
    fps: float
    latency_ms: float


@dataclass
class CongestionScore:
    """Congestion estimation result."""
    score: float  # 0-100
    category: str  # Low/Moderate/High/Severe
    confidence: float  # 0-1
    observations_used: int
    density: float
    slow_vehicle_ratio: float
    stopped_vehicle_ratio: float
    density_trend: str  # increasing/decreasing/stable
    data_quality: str  # good/fair/poor
    timestamp: str
    details: Dict[str, Any] = field(default_factory=dict)


@dataclass
class BehaviorSignal:
    """Traffic behavior signal."""
    signal: str
    confidence: float
    description: str
    data_quality: str
    timestamp: str
    details: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ThroughputMetrics:
    """Vehicle throughput metrics."""
    total_crossings: int
    crossings_by_class: Dict[str, int]
    vehicles_per_minute: float
    unique_tracks_crossed: int
    measurement_window_seconds: float
    session_id: Optional[int]
    timestamp: str
    data_quality: str
    extrapolation_note: str


from dataclasses import dataclass, field
from typing import Any, Deque, Dict, List, Optional, Tuple, Set
import json


class TrafficIntelligence:
    """
    Core traffic intelligence engine.

    Computes congestion scores, behavior signals, and throughput metrics
    from YOLO detection and tracking data.
    """

    def __init__(self, config: Optional[Dict[str, Any]] = None):
        self.config = {**DEFAULT_CONFIG, **(config or {})}
        self._lock = threading.RLock()

        # Frame observation buffer (bounded)
        max_frames = self.config["congestion_smoothing_window"] * 2
        self._frame_buffer: Deque[FrameObservation] = deque(maxlen=max_frames)

        # Track history for movement analysis
        self._track_history: Dict[int, Deque[TrackObservation]] = {}
        self._max_track_history = self.config["movement_window"]

        # Virtual line counting
        self._counting_line: Optional[Tuple[Tuple[float, float], Tuple[float, float]]] = None
        self._crossed_tracks: Dict[int, int] = {}  # track_id -> last_frame_crossed
        self._crossing_counts: Dict[str, int] = {cls: 0 for cls in ["car", "motorcycle", "bus", "truck", "bicycle"]}
        self._unique_crossed: Set[int] = set()

        # Congestion score smoothing (EMA)
        self._smoothed_congestion: Optional[float] = None
        self._last_congestion_score: Optional[CongestionScore] = None

        # Congestion history (for historical analysis)
        self._congestion_history: Deque[CongestionScore] = deque(maxlen=1000)

        # Throughput measurement
        self._throughput_window_start: float = time.time()
        self._window_crossings: int = 0

        # Session context
        self._current_session_id: Optional[int] = None
        self._session_start_time: float = time.time()

        # ROI for density calculation (normalized 0-1 coordinates)
        self._roi: Optional[Tuple[float, float, float, float]] = None  # x1, y1, x2, y2 in 0-1

    def set_config(self, key: str, value: Any) -> None:
        """Update a configuration parameter."""
        with self._lock:
            if key in self.config:
                self.config[key] = value

    def set_session(self, session_id: Optional[int]) -> None:
        """Set the current session ID and reset session-specific state."""
        with self._lock:
            self._current_session_id = session_id
            self._session_start_time = time.time()
            self._window_crossings = 0
            self._throughput_window_start = time.time()

    def set_counting_line(self, x1: float, y1: float, x2: float, y2: float) -> None:
        """Set virtual counting line (normalized 0-1 coordinates)."""
        with self._lock:
            self._counting_line = ((x1, y1), (x2, y2))
            self._crossed_tracks.clear()
            self._unique_crossed.clear()
            self._crossing_counts = {cls: 0 for cls in self._crossing_counts}

    def set_roi(self, x1: float, y1: float, x2: float, y2: float) -> None:
        """Set region of interest for density calculation (normalized 0-1)."""
        with self._lock:
            self._roi = (x1, y1, x2, y2)

    def process_frame(self, frame_data: Dict[str, Any]) -> None:
        """
        Process a frame's detection/tracking data.

        Expected frame_data keys:
        - frame_number: int
        - timestamp: float (unix timestamp)
        - vehicle_count: int
        - counts: Dict[str, int] (per-class counts)
        - unique_count: int
        - tracked_ids: List[int]
        - tracks: List[Dict] with keys: track_id, class_name, x, y, w, h
        - fps: float
        - latency_ms: float
        """
        with self._lock:
            timestamp = frame_data.get("timestamp", time.time())
            frame_number = frame_data.get("frame_number", 0)

            # Build track observations
            tracks = {}
            tracks_data = frame_data.get("tracks", [])
            for t in tracks_data:
                tid = t.get("track_id")
                if tid is None:
                    continue

                x = t.get("x", 0) + t.get("w", 0) / 2  # center x
                y = t.get("y", 0) + t.get("h", 0) / 2  # center y

                # Calculate speed if we have history
                speed_px = 0.0
                displacement = 0.0
                if tid in self._track_history and self._track_history[tid]:
                    last_obs = self._track_history[tid][-1]
                    dx = x - last_obs.x
                    dy = y - last_obs.y
                    speed_px = (dx**2 + dy**2)**0.5
                    # Total displacement from first observation
                    first_obs = self._track_history[tid][0]
                    disp_dx = x - first_obs.x
                    disp_dy = y - first_obs.y
                    displacement = (disp_dx**2 + disp_dy**2)**0.5

                obs = TrackObservation(
                    track_id=tid,
                    class_name=t.get("class_name", "unknown"),
                    x=x,
                    y=y,
                    width=t.get("w", 0),
                    height=t.get("h", 0),
                    timestamp=timestamp,
                    frame_number=frame_number,
                    speed_px=speed_px,
                    displacement=displacement,
                )
                tracks[tid] = obs

                # Update track history
                if tid not in self._track_history:
                    self._track_history[tid] = deque(maxlen=self._max_track_history)
                self._track_history[tid].append(obs)

            # Create frame observation
            frame_obs = FrameObservation(
                frame_number=frame_data.get("frame_number", 0),
                timestamp=timestamp,
                vehicle_count=frame_data.get("vehicle_count", 0),
                counts_by_class=frame_data.get("counts", {}),
                unique_count=frame_data.get("unique_count", 0),
                tracked_ids=frame_data.get("tracked_ids", []),
                tracks=tracks,
                fps=frame_data.get("fps", 0),
                latency_ms=frame_data.get("latency_ms", 0),
            )

            self._frame_buffer.append(frame_obs)

            # Clean up old track history
            current_frame = frame_number
            for tid in list(self._track_history.keys()):
                if self._track_history[tid] and \
                   current_frame - self._track_history[tid][-1].frame_number > self._max_track_history * 2:
                    del self._track_history[tid]

            # Process virtual line crossings
            if self._counting_line:
                self._process_line_crossings(tracks, frame_number)

            # Prune old congestion history
            self._prune_history()

    def _process_line_crossings(self, tracks: Dict[int, TrackObservation], current_frame: int) -> None:
        """Process virtual line crossings for throughput counting."""
        if not self._counting_line:
            return

        (x1, y1), (x2, y2) = self._counting_line

        for tid, obs in tracks.items():
            # Check cooldown
            if tid in self._crossed_tracks:
                last_cross = self._crossed_tracks[tid]
                if current_frame - last_cross < self.config["counting_line_cooldown"]:
                    continue

            # Check if track crossed the line
            # Simple line crossing: check if center point crossed the line
            # Using cross product to determine which side of line the point is on
            def side_of_line(px: float, py: float) -> float:
                return (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)

            current_side = side_of_line(obs.x, obs.y)

            # Check previous position if available
            if tid in self._track_history and len(self._track_history[tid]) > 1:
                prev_obs = self._track_history[tid][-2]
                prev_side = side_of_line(prev_obs.x, prev_obs.y)

                # Crossing detected if sides differ
                if current_side * prev_side < 0:
                    # Check if within buffer zone of the line segment
                    # Project point onto line and check if within segment bounds
                    line_len_sq = (x2 - x1)**2 + (y2 - y1)**2
                    if line_len_sq > 0:
                        t = max(0, min(1, ((obs.x - x1) * (x2 - x1) + (obs.y - y1) * (y2 - y1)) / line_len_sq))
                        proj_x = x1 + t * (x2 - x1)
                        proj_y = y1 + t * (y2 - y1)
                        dist_to_line = ((obs.x - proj_x)**2 + (obs.y - proj_y)**2)**0.5

                        if dist_to_line <= self.config["virtual_line_buffer"]:
                            # Valid crossing
                            self._crossed_tracks[tid] = current_frame
                            self._crossing_counts[obs.class_name] = self._crossing_counts.get(obs.class_name, 0) + 1
                            self._unique_crossed.add(tid)
                            self._window_crossings += 1

    def _prune_history(self) -> None:
        """Remove old entries from congestion history."""
        cutoff = time.time() - self.config["max_observation_age_seconds"]
        while self._congestion_history:
            try:
                ts = datetime.fromisoformat(self._congestion_history[0].timestamp).timestamp()
            except (ValueError, AttributeError):
                ts = 0.0
            if ts < cutoff:
                self._congestion_history.popleft()
            else:
                break

    def get_congestion_score(self) -> Optional[CongestionScore]:
        """Calculate current congestion score with temporal smoothing."""
        with self._lock:
            if not self._frame_buffer:
                return None

            # Need minimum observations
            if len(self._frame_buffer) < self.config["congestion_min_observations"]:
                return CongestionScore(
                    score=0.0,
                    category="Unknown",
                    confidence=0.0,
                    observations_used=len(self._frame_buffer),
                    density=0.0,
                    slow_vehicle_ratio=0.0,
                    stopped_vehicle_ratio=0.0,
                    density_trend="insufficient_data",
                    data_quality="insufficient",
                    timestamp=datetime.now(timezone.utc).isoformat(),
                    details={"reason": "insufficient_observations", "min_required": self.config["congestion_min_observations"]}
                )

            # Get recent frames
            recent_frames = list(self._frame_buffer)[-self.config["congestion_smoothing_window"]:]

            # Calculate density (vehicles per unit area in ROI)
            density = self._calculate_density(recent_frames)

            # Calculate movement ratios
            slow_ratio, stopped_ratio = self._calculate_movement_ratios()

            # Calculate density trend
            density_trend = self._calculate_density_trend()

            # Raw congestion score (0-100)
            raw_score = self._compute_raw_congestion_score(
                density, slow_ratio, stopped_ratio
            )

            # Apply EMA smoothing
            if self._smoothed_congestion is None:
                self._smoothed_congestion = raw_score
            else:
                alpha = self.config["congestion_ema_alpha"]
                self._smoothed_congestion = alpha * raw_score + (1 - alpha) * self._smoothed_congestion

            score = max(0.0, min(100.0, self._smoothed_congestion))
            category = self._score_to_category(score)

            # Confidence based on observation count and data quality
            confidence = self._calculate_confidence(len(recent_frames))
            data_quality = self._assess_data_quality(len(recent_frames))

            result = CongestionScore(
                score=round(score, 1),
                category=category,
                confidence=round(confidence, 2),
                observations_used=len(recent_frames),
                density=round(density, 3),
                slow_vehicle_ratio=round(slow_ratio, 3),
                stopped_vehicle_ratio=round(stopped_ratio, 3),
                density_trend=density_trend,
                data_quality=data_quality,
                timestamp=datetime.now(timezone.utc).isoformat(),
                details={
                    "raw_score": round(raw_score, 1),
                    "smoothed_score": round(self._smoothed_congestion, 1),
                    "frame_count": len(recent_frames),
                    "unique_tracks": len(set().union(*[set(f.tracks.keys()) for f in recent_frames])),
                    "roi_configured": self._roi is not None,
                }
            )

            self._last_congestion_score = result
            self._congestion_history.append(result)
            return result

    def _calculate_density(self, frames: List[FrameObservation]) -> float:
        """Calculate vehicle density in ROI."""
        if not frames:
            return 0.0

        if self._roi:
            # ROI-based density: vehicles per unit area
            x1, y1, x2, y2 = self._roi
            roi_area = max(0.001, (x2 - x1) * (y2 - y1))  # normalized area
            avg_count = sum(f.vehicle_count for f in frames) / len(frames)
            return avg_count / roi_area
        else:
            # Frame-based density: average vehicles per frame
            return sum(f.vehicle_count for f in frames) / len(frames)

    def _calculate_movement_ratios(self) -> Tuple[float, float]:
        """Calculate ratio of slow and stopped vehicles."""
        if not self._frame_buffer:
            return 0.0, 0.0

        recent = list(self._frame_buffer)[-self.config["movement_window"]:]
        if not recent:
            return 0.0, 0.0

        slow_count = 0
        stopped_count = 0
        total_tracks = 0

        for frame in recent:
            for tid, track in frame.tracks.items():
                total_tracks += 1
                if track.speed_px <= self.config["stopped_speed_threshold_px"]:
                    stopped_count += 1
                elif track.speed_px <= self.config["slow_speed_threshold_px"]:
                    slow_count += 1

        if total_tracks == 0:
            return 0.0, 0.0

        return slow_count / total_tracks, stopped_count / total_tracks

    def _calculate_density_trend(self) -> str:
        """Determine if density is increasing, decreasing, or stable."""
        if len(self._frame_buffer) < self.config["min_observations_for_trend"]:
            return "insufficient_data"

        window = self.config["density_trend_window"]
        if len(self._frame_buffer) < window:
            return "insufficient_data"

        recent = list(self._frame_buffer)[-window:]
        first_half = recent[:len(recent)//2]
        second_half = recent[len(recent)//2:]

        if not first_half or not second_half:
            return "stable"

        first_density = sum(f.vehicle_count for f in first_half) / len(first_half)
        second_density = sum(f.vehicle_count for f in second_half) / len(second_half)

        if first_density == 0:
            return "increasing" if second_density > 0 else "stable"

        change = (second_density - first_density) / first_density
        threshold = self.config["density_change_threshold"]

        if change > threshold:
            return "increasing"
        elif change < -threshold:
            return "decreasing"
        return "stable"

    def _compute_raw_congestion_score(
        self,
        density: float,
        slow_ratio: float,
        stopped_ratio: float
    ) -> float:
        """Compute raw congestion score from components."""
        # Weighted combination
        # Density: 40%, Stopped: 35%, Slow: 25%
        density_score = min(100, density * 100)  # scale density
        stopped_score = stopped_ratio * 100
        slow_score = slow_ratio * 100

        score = 0.4 * density_score + 0.35 * stopped_score + 0.25 * slow_score
        return min(100.0, max(0.0, score))

    def _score_to_category(self, score: float) -> str:
        for low, high, cat in CONGESTION_CATEGORIES:
            if low <= score <= high:
                return cat
        return "Unknown"

    def _calculate_confidence(self, observation_count: int) -> float:
        """Calculate confidence based on observation count."""
        min_obs = self.config["congestion_min_observations"]
        max_obs = self.config["congestion_smoothing_window"]
        if observation_count >= max_obs:
            return 1.0
        elif observation_count >= min_obs:
            return observation_count / max_obs
        return 0.0

    def _assess_data_quality(self, observation_count: int) -> str:
        """Assess data quality."""
        min_obs = self.config["congestion_min_observations"]
        max_obs = self.config["congestion_smoothing_window"]
        if observation_count >= max_obs:
            return "good"
        elif observation_count >= min_obs:
            return "fair"
        return "poor"

    def get_behavior_signals(self) -> List[BehaviorSignal]:
        """Analyze traffic behavior patterns."""
        with self._lock:
            signals = []

            if len(self._frame_buffer) < self.config["min_observations_for_trend"]:
                return [BehaviorSignal(
                    signal="insufficient_data",
                    confidence=0.0,
                    description="Insufficient observations for behavior analysis",
                    data_quality="insufficient",
                    timestamp=datetime.now(timezone.utc).isoformat()
                )]

            # Get congestion score for context
            congestion = self.get_congestion_score()

            # 1. Density trend
            density_trend = self._calculate_density_trend()
            if density_trend == "increasing":
                signals.append(BehaviorSignal(
                    signal="increasing_density",
                    confidence=0.8,
                    description="Vehicle density is increasing over the observation window",
                    data_quality=self._assess_data_quality(len(self._frame_buffer)),
                    timestamp=datetime.now(timezone.utc).isoformat(),
                    details={"trend": density_trend}
                ))
            elif density_trend == "decreasing":
                signals.append(BehaviorSignal(
                    signal="decreasing_density",
                    confidence=0.8,
                    description="Vehicle density is decreasing over the observation window",
                    data_quality=self._assess_data_quality(len(self._frame_buffer)),
                    timestamp=datetime.now(timezone.utc).isoformat(),
                    details={"trend": density_trend}
                ))

            # 2. Sustained high occupancy
            if congestion and congestion.score >= 50:
                # Check if sustained
                recent_scores = [c.score for c in list(self._congestion_history)[-10:]]
                if len(recent_scores) >= 5 and all(s >= 40 for s in recent_scores):
                    signals.append(BehaviorSignal(
                        signal="sustained_high_occupancy",
                        confidence=0.75,
                        description="Congestion has been elevated for multiple observation windows",
                        data_quality=self._assess_data_quality(len(self._congestion_history)),
                        timestamp=datetime.now(timezone.utc).isoformat(),
                        details={"recent_scores": recent_scores[-5:]}
                    ))

            # 3. Possible slowdown
            if congestion and congestion.slow_vehicle_ratio > 0.3:
                signals.append(BehaviorSignal(
                    signal="possible_slowdown",
                    confidence=0.65,
                    description=f"High ratio of slow-moving vehicles ({congestion.slow_vehicle_ratio:.1%})",
                    data_quality=self._assess_data_quality(len(self._frame_buffer)),
                    timestamp=datetime.now(timezone.utc).isoformat(),
                    details={"slow_ratio": congestion.slow_vehicle_ratio}
                ))

            # 4. Possible stopped traffic
            if congestion and congestion.stopped_vehicle_ratio > 0.2:
                signals.append(BehaviorSignal(
                    signal="possible_stopped_traffic",
                    confidence=0.7,
                    description=f"Significant ratio of stopped vehicles ({congestion.stopped_vehicle_ratio:.1%})",
                    data_quality=self._assess_data_quality(len(self._frame_buffer)),
                    timestamp=datetime.now(timezone.utc).isoformat(),
                    details={"stopped_ratio": congestion.stopped_vehicle_ratio}
                ))

            # 4. Throughput changes
            throughput = self.get_throughput_metrics()
            if throughput:
                # Compare recent vs earlier throughput
                pass  # Could add throughput trend detection here

            # 5. Sudden condition change
            if len(self._congestion_history) >= 2:
                last_score = self._congestion_history[-1].score
                prev_score = self._congestion_history[-2].score
                change = abs(last_score - prev_score)
                if change > 30:  # Sudden 30+ point change
                    signals.append(BehaviorSignal(
                        signal="sudden_condition_change",
                        confidence=0.6,
                        description=f"Congestion score changed by {change:.1f} points",
                        data_quality="fair",
                        timestamp=datetime.now(timezone.utc).isoformat(),
                        details={"change": change, "from": prev_score, "to": last_score}
                    ))

            return signals if signals else [BehaviorSignal(
                signal="normal",
                confidence=0.5,
                description="No significant traffic behavior signals detected",
                data_quality=self._assess_data_quality(len(self._frame_buffer)),
                timestamp=datetime.now(timezone.utc).isoformat()
            )]

    def get_throughput_metrics(self) -> Optional[ThroughputMetrics]:
        """Calculate vehicle throughput metrics."""
        with self._lock:
            if not self._counting_line:
                return None

            window_seconds = time.time() - self._throughput_window_start
            if window_seconds < 1:
                return None

            vpm = (self._window_crossings / window_seconds) * 60 if window_seconds > 0 else 0

            return ThroughputMetrics(
                total_crossings=sum(self._crossing_counts.values()),
                crossings_by_class=dict(self._crossing_counts),
                vehicles_per_minute=round(vpm, 1),
                unique_tracks_crossed=len(self._unique_crossed),
                measurement_window_seconds=round(window_seconds, 1),
                session_id=self._current_session_id,
                timestamp=datetime.now(timezone.utc).isoformat(),
                data_quality="good" if window_seconds >= 60 else "fair",
                extrapolation_note=(
                    f"Rate extrapolated from {window_seconds:.0f}s window. "
                    f"Longer observation needed for stable rate."
                    if window_seconds < 300 else
                    "Rate measured over 5+ minute window."
                )
            )

    def get_congestion_history(self, limit: int = 100) -> List[CongestionScore]:
        """Get recent congestion history."""
        with self._lock:
            return list(self._congestion_history)[-limit:]

    def get_status(self) -> Dict[str, Any]:
        """Get comprehensive status for API response."""
        with self._lock:
            congestion = self.get_congestion_score()
            signals = self.get_behavior_signals()
            throughput = self.get_throughput_metrics()

            return {
                "congestion": congestion.__dict__ if congestion else None,
                "behavior_signals": [s.__dict__ for s in signals],
                "throughput": throughput.__dict__ if throughput else None,
                "frame_buffer_size": len(self._frame_buffer),
                "active_tracks": len(self._track_history),
                "counting_line_configured": self._counting_line is not None,
                "roi_configured": self._roi is not None,
                "session_id": self._current_session_id,
                "uptime_seconds": round(time.time() - self._session_start_time, 1),
            }

    def reset(self) -> None:
        """Reset all state."""
        with self._lock:
            self._frame_buffer.clear()
            self._track_history.clear()
            self._crossed_tracks.clear()
            self._crossing_counts = {cls: 0 for cls in self._crossing_counts}
            self._unique_crossed.clear()
            self._smoothed_congestion = None
            self._last_congestion_score = None
            self._congestion_history.clear()
            self._window_crossings = 0
            self._throughput_window_start = time.time()


# Global instance
_traffic_intelligence: Optional[TrafficIntelligence] = None
_intelligence_lock = threading.Lock()


def get_traffic_intelligence(config: Optional[Dict[str, Any]] = None) -> TrafficIntelligence:
    """Get or create the global traffic intelligence instance."""
    global _traffic_intelligence
    with _intelligence_lock:
        if _traffic_intelligence is None:
            _traffic_intelligence = TrafficIntelligence(config)
        return _traffic_intelligence


def reset_traffic_intelligence() -> None:
    """Reset the global instance (for testing)."""
    global _traffic_intelligence
    with _intelligence_lock:
        if _traffic_intelligence:
            _traffic_intelligence.reset()
            _traffic_intelligence = None


class IncidentDetector:
    """Simple traffic intelligence detector for testing."""
    def __init__(self):
        self._active_incidents = {}
        self._incident_id_counter = 0

    def detect(self, status, backend_status):
        return []

    def get_active_incidents(self):
        return [inc for inc in self._active_incidents.values() if not inc.get('acknowledged', False)]

    def acknowledge(self, incident_id):
        for inc in self._active_incidents.values():
            if inc['id'] == incident_id:
                inc['acknowledged'] = True
                return True
        return False

    def reset(self):
        self._active_incidents.clear()
        self._incident_id_counter = 0

def get_incident_detector() -> IncidentDetector:
    """Get or create the global incident detector instance."""
    global _incident_detector
    with _incident_detector_lock:
        if _incident_detector is None:
            _incident_detector = IncidentDetector()
        return _incident_detector


def reset_incident_detector() -> None:
    """Reset the global incident detector (for testing)."""
    global _incident_detector
    with _incident_detector_lock:
        if _incident_detector:
            _incident_detector.reset()
            _incident_detector = None



class IncidentDetector:
    """Simple traffic intelligence detector for testing."""
    def __init__(self):
        self._active_incidents = {}
        self._incident_id_counter = 0

    def detect(self, status, backend_status):
        return []

    def get_active_incidents(self):
        return [inc for inc in self._active_incidents.values() if not inc.get('acknowledged', False)]

    def acknowledge(self, incident_id):
        for inc in self._active_incidents.values():
            if inc['id'] == incident_id:
                inc['acknowledged'] = True
                return True
        return False

    def reset(self):
        self._active_incidents.clear()
        self._incident_id_counter = 0

def get_incident_detector() -> IncidentDetector:
    """Get or create the global incident detector instance."""
    global _incident_detector
    with _incident_detector_lock:
        if _incident_detector is None:
            _incident_detector = IncidentDetector()
        return _incident_detector


def reset_incident_detector() -> None:
    """Reset the global incident detector (for testing)."""
    global _incident_detector
    with _incident_detector_lock:
        if _incident_detector:
            _incident_detector.reset()
            _incident_detector = None


_incident_detector_lock = threading.Lock()
_incident_detector = None

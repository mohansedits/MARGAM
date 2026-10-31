# Stage 8 Implementation Plan

## Overview
Implement traffic intelligence module with congestion estimation, behavior analysis, flow metrics, and UI integration.

## Phase 1: Backend - Core Traffic Intelligence Module
- [ ] Create `traffic_intelligence.py` - core calculation module
- [ ] Add congestion estimation (0-100 score with temporal smoothing)
- [ ] Add traffic behavior analysis (density trends, slowdown detection)
- [ ] Add vehicle flow/throughput calculation (virtual line counting)
- [ ] Add database schema for traffic observations and congestion history
- [ ] Add API endpoints: `/api/traffic/congestion`, `/api/traffic/behavior`, `/api/traffic/throughput`, `/api/traffic/observations`

## Phase 2: Backend - Integration with YOLO Pipeline
- [ ] Hook traffic intelligence into `make_frame()`
- [ ] Collect observations per frame with timestamps
- [ ] Persist congestion history to database periodically
- [ ] Add `/api/traffic/status` endpoint for real-time data

## Phase 3: Frontend - Traffic Intelligence UI
- [ ] Create `TrafficIntelligence.tsx` component
- [ ] Add congestion score card with gauge visualization
- [ ] Add density trend chart
- [ ] Add behavior indicators (slowdown, stopped, density changes)
- [ ] Add throughput display
- [ ] Add data quality indicators
- [ ] Integrate into `TrafficAnalytics.tsx` and/or new section

## Phase 4: Map Integration
- [ ] Add congestion markers to `LiveCityMap.tsx`
- [ ] Show congestion score/category on map markers
- [ ] Add congestion legend to map

## Phase 5: Historical Analytics
- [ ] Add historical congestion trends to `TrafficAnalytics.tsx`
- [ ] Add session comparison for congestion
- [ ] Add historical density trends

## Phase 6: Tests and Validation
- [ ] Python unit tests for traffic_intelligence module
- [ ] TypeScript checks
- [ ] Production build
- [ ] Database migration test
- [ ] Manual verification with real video

## Database Schema Changes
- Add `traffic_observations` table for frame-level observations
- Add `congestion_history` table for congestion score history
- Add `throughput_counts` table for virtual line counts
- Add indexes for time-series queries

## API Endpoints to Add
- `GET /api/traffic/status` - Real-time congestion status
- `GET /api/traffic/congestion` - Current congestion score and category
- `GET /api/traffic/behavior` - Current behavior signals
- `GET /api/traffic/throughput` - Throughput metrics
- `GET /api/traffic/history` - Historical congestion data
- `GET /api/traffic/observations` - Raw observations for analysis
import React, { useEffect, useRef, useCallback } from 'react';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type {
  Flower,
  GardenConfig,
  SparkleParticle,
  Butterfly,
} from '../types/flower';
import type { GestureType, Point2D } from '../types/hand';

import { PositionSmoother } from '../lib/smoothing';
import { processHandFrame } from '../lib/handTracking';
import { createRandomFlower, drawFlower } from '../lib/flowerSystem';

import {
  createBurstSparkles,
  updateSparkles,
  drawSparkles,
  drawFingerCursor,
} from '../lib/particles';

import {
  createButterfly,
  updateButterflies,
  drawButterfly,
} from '../lib/butterflies';

interface FlowerCanvasProps {
  landmarker: HandLandmarker | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  config: GardenConfig;
  onFlowerCountChange?: (count: number) => void;
  onGestureChange?: (gesture: GestureType) => void;
  onInteractionStart?: () => void;
  clearTrigger?: number;
}

export const FlowerCanvas: React.FC<FlowerCanvasProps> = ({
  landmarker,
  videoRef,
  config,
  onFlowerCountChange,
  onGestureChange,
  onInteractionStart,
  clearTrigger = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const flowersRef = useRef<Flower[]>([]);
  const sparklesRef = useRef<SparkleParticle[]>([]);
  const butterfliesRef = useRef<Butterfly[]>([]);

  const smoothersRef = useRef([
    new PositionSmoother(config.smoothingFactor),
    new PositionSmoother(config.smoothingFactor),
  ]);

  const lastSpawnPosRef = useRef<(Point2D | null)[]>([null, null]);
  const pinchCooldownRef = useRef<number[]>([0, 0]);
  const boomCooldownRef = useRef<number>(0);
  const lastGestureRef = useRef<GestureType>('NONE');

  const animationFrameId = useRef<number | null>(null);
  const prevClearTrigger = useRef<number>(clearTrigger);
  const lastCountRef = useRef<number>(-1);

  useEffect(() => {
    smoothersRef.current.forEach((s) =>
      s.setSmoothingFactor(config.smoothingFactor)
    );
  }, [config.smoothingFactor]);

  // Clear the garden
  const clearGarden = useCallback(() => {
    flowersRef.current.forEach((f) => {
      f.isDying = true;
      f.dieProgress = 0;
    });

    flowersRef.current.slice(0, 40).forEach((f) => {
      sparklesRef.current.push(
        ...createBurstSparkles(f.x, f.y, 3)
      );
    });
  }, []);

  useEffect(() => {
    if (clearTrigger !== prevClearTrigger.current) {
      prevClearTrigger.current = clearTrigger;
      clearGarden();
    }
  }, [clearTrigger, clearGarden]);

  // Explode flowers when the palm moves quickly
  const triggerPalmBoom = useCallback((boomCenter: Point2D) => {
    flowersRef.current.forEach((f) => {
      const dx = f.x - boomCenter.x;
      const dy = f.y - boomCenter.y;
      const dist = Math.hypot(dx, dy) || 1;

      const force =
        Math.min(25, 4500 / dist) +
        8 +
        Math.random() * 12;

      f.isExploding = true;
      f.vx = (dx / dist) * force;
      f.vy = (dy / dist) * force - (2 + Math.random() * 5);
      f.spinSpeed = (Math.random() - 0.5) * 0.3;

      sparklesRef.current.push(
        ...createBurstSparkles(f.x, f.y, 4)
      );
    });

    sparklesRef.current.push(
      ...createBurstSparkles(boomCenter.x, boomCenter.y, 60)
    );
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let running = true;
    let lastButterflyTime = 0;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();

      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const animate = (timestamp: number) => {
      if (!running) return;

      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const timeSec = timestamp / 1000;

      ctx.clearRect(0, 0, width, height);

      // Process webcam hand tracking
      const video = videoRef.current;

      let hands: ReturnType<typeof processHandFrame> = [];

      if (landmarker && video && video.readyState >= 2) {
        try {
          hands = processHandFrame(
            landmarker,
            video,
            timestamp,
            width,
            height
          );
        } catch (error) {
          console.error('Hand tracking error:', error);
        }
      }

      // Process detected hands
      hands.forEach((hand) => {
        const handIndex = hand.index;

        const fingerPosition =
          smoothersRef.current[handIndex].update(
            hand.indexFingerTip
          );

        const gesture = hand.gesture;

        if (gesture !== lastGestureRef.current) {
          onGestureChange?.(gesture);
          lastGestureRef.current = gesture;
        }

        // Generate flowers using pinch gesture
        if (gesture === 'PINCH') {
          if (timestamp > (pinchCooldownRef.current[handIndex] || 0)) {
            const flower = createRandomFlower(
              fingerPosition.x,
              fingerPosition.y,
              config.minFlowerSize,
              config.maxFlowerSize
            );

            flowersRef.current.push(flower);

            sparklesRef.current.push(
              ...createBurstSparkles(
                fingerPosition.x,
                fingerPosition.y,
                5
              )
            );

            pinchCooldownRef.current[handIndex] = timestamp + 180;

            onInteractionStart?.();
          }
        }

        // Generate flowers using pointing gesture
        if (gesture === 'POINTING') {
          const previous = lastSpawnPosRef.current[handIndex];

          const distance = previous
            ? Math.hypot(
                fingerPosition.x - previous.x,
                fingerPosition.y - previous.y
              )
            : Infinity;

          if (distance >= config.spawnDistance) {
            if (flowersRef.current.length < config.maxFlowers) {
              flowersRef.current.push(
                createRandomFlower(
                  fingerPosition.x,
                  fingerPosition.y,
                  config.minFlowerSize,
                  config.maxFlowerSize
                )
              );

              sparklesRef.current.push(
                ...createBurstSparkles(
                  fingerPosition.x,
                  fingerPosition.y,
                  2
                )
              );

              onInteractionStart?.();
            }

            lastSpawnPosRef.current[handIndex] = {
              ...fingerPosition,
            };
          }
        } else {
          lastSpawnPosRef.current[handIndex] = null;
        }

        // Fast open-palm movement creates a flower explosion
        if (
          gesture === 'PALM_BOOM' &&
          timestamp > boomCooldownRef.current
        ) {
          triggerPalmBoom(hand.palmCenter);
          boomCooldownRef.current = timestamp + 1000;
          onInteractionStart?.();
        }

        // Draw finger cursor
        drawFingerCursor(
          ctx,
          fingerPosition.x,
          fingerPosition.y,
          timeSec,
          gesture === 'PINCH' || gesture === 'POINTING'
        );
      });

      // Reset gesture display when no hands are detected
      if (hands.length === 0) {
        if (lastGestureRef.current !== 'NONE') {
          lastGestureRef.current = 'NONE';
          onGestureChange?.('NONE');
        }
      }

      // Draw hand landmarks when enabled
      if (config.showLandmarks && hands.length > 0) {
        hands.forEach((hand) => {
          ctx.save();
          ctx.fillStyle = '#38BDF8';

          hand.landmarks.forEach((point) => {
            const x = (1 - point.x) * width;
            const y = point.y * height;

            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();
          });

          ctx.restore();
        });
      }

      // Update and draw flowers
      flowersRef.current = flowersRef.current.filter((f) => {
        if (f.isExploding) {
          f.x += f.vx || 0;
          f.y += f.vy || 0;

          f.vx = (f.vx || 0) * 0.97;
          f.vy = (f.vy || 0) * 0.97;

          f.rotation += f.spinSpeed || 0;

          f.opacity -= 0.008;

          if (f.opacity <= 0) return false;
        } else {
          if (f.currentScale < f.targetScale) {
            f.currentScale +=
              (f.targetScale - f.currentScale) * 0.08;
          }

          f.rotation += f.rotationSpeed;

          if (f.isDying) {
            f.opacity -= 0.035;
            f.currentScale *= 0.98;

            if (f.opacity <= 0) return false;
          }

          if (
            config.flowerLifetime > 0 &&
            Date.now() - f.createdAt > config.flowerLifetime
          ) {
            f.isDying = true;
          }
        }

        drawFlower(ctx, f, timeSec);
        return true;
      });

      // Update and draw sparkles
      sparklesRef.current = updateSparkles(sparklesRef.current);
      drawSparkles(ctx, sparklesRef.current);

      // Update butterflies
      if (config.enableButterflies) {
        if (
          timestamp - lastButterflyTime > 4000 &&
          butterfliesRef.current.length < 8
        ) {
          butterfliesRef.current.push(
            createButterfly(
              width,
              height,
              flowersRef.current
            )
          );

          lastButterflyTime = timestamp;
        }

        butterfliesRef.current = updateButterflies(
          butterfliesRef.current,
          width,
          height,
          flowersRef.current,
          timeSec
        );

        butterfliesRef.current.forEach((butterfly) => {
          drawButterfly(ctx, butterfly);
        });
      } else {
        butterfliesRef.current = [];
      }

      // Notify app about flower count
      if (lastCountRef.current !== flowersRef.current.length) {
        lastCountRef.current = flowersRef.current.length;
        onFlowerCountChange?.(flowersRef.current.length);
      }

      animationFrameId.current =
        requestAnimationFrame(animate);
    };

    animationFrameId.current = requestAnimationFrame(animate);

    return () => {
      running = false;
      window.removeEventListener('resize', resizeCanvas);

      if (animationFrameId.current !== null) {
        cancelAnimationFrame(animationFrameId.current);
      }
    };
  }, [
    landmarker,
    videoRef,
    config,
    onFlowerCountChange,
    onGestureChange,
    onInteractionStart,
    triggerPalmBoom,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full"
    />
  );
};

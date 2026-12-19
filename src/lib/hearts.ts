

export interface HeartParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
  life: number;
  color: string;
}

const HEART_COLORS = [
  '#ff1744',
  '#ff4081',
  '#f50057',
  '#ff80ab',
  '#ff4d6d',
  '#ffb6c1',
  '#e040fb',
];

export function createHeartBurst(
  x: number,
  y: number,
  count = 45
): HeartParticle[] {
  return Array.from({ length: count }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 7;

    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      size: 10 + Math.random() * 22,
      rotation: Math.random() * Math.PI,
      rotationSpeed: (Math.random() - 0.5) * 0.12,
      opacity: 1,
      life: 100 + Math.random() * 80,
      color: HEART_COLORS[
        Math.floor(Math.random() * HEART_COLORS.length)
      ],
    };
  });
}

export function updateHearts(
  hearts: HeartParticle[]
): HeartParticle[] {
  return hearts.filter((heart) => {
    heart.x += heart.vx;
    heart.y += heart.vy;

    heart.vx *= 0.985;
    heart.vy *= 0.985;
    heart.vy -= 0.025;

    heart.rotation += heart.rotationSpeed;
    heart.life -= 1;
    heart.opacity = Math.max(0, heart.life / 100);

    return heart.life > 0;
  });
}

export function drawHearts(
  ctx: CanvasRenderingContext2D,
  hearts: HeartParticle[]
) {
  hearts.forEach((heart) => {
    ctx.save();

    ctx.translate(heart.x, heart.y);
    ctx.rotate(heart.rotation);
    ctx.scale(heart.size / 20, heart.size / 20);

    ctx.globalAlpha = heart.opacity;
    ctx.fillStyle = heart.color;
    ctx.shadowColor = heart.color;
    ctx.shadowBlur = 15;

    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.bezierCurveTo(-18, -5, -12, -18, 0, -9);
    ctx.bezierCurveTo(12, -18, 18, -5, 0, 7);

    ctx.fill();
    ctx.restore();
  });
}
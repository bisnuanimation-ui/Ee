import express from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_PRINCIPLES: Record<string, string> = {
  squash_stretch: 'Squash & Stretch (preserve total volume while compressing on contact and stretching along velocity)',
  anticipation: 'Anticipation (brief reverse counter-move before primary launch)',
  staging: 'Staging (keep silhouette clean, readable, and centered in negative space)',
  pose_to_pose: 'Straight Ahead & Pose to Pose (crisp key pose anchors with balanced breakdown frame)',
  follow_through: 'Follow Through & Overlapping Action (trailing parts lag behind primary mass and settle late)',
  slow_in_out: 'Slow In & Slow Out (tight spacing near keyframes, wider spacing mid-flight)',
  arcs: 'Arcs (follow natural curved parabolic/pendulum trajectory instead of linear line)',
  secondary_action: 'Secondary Action (subtle complementary tilt/shear reinforcing the main pose)',
  timing: 'Timing (deliberate frame spacing rhythm communicating weight and snap)',
  exaggeration: 'Exaggeration (tastefully amplified peaks without breaking model identity)',
  solid_drawing: 'Solid Drawing (maintain consistent line weight, volume, and silhouette proportions)',
  appeal: 'Appeal (pleasing rhythmic silhouettes, clean tangents, zero awkward distortion)',
};

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(value: unknown): { mime_type: string; data: string } | null {
  if (typeof value !== 'string') return null;
  const match = value.match(DATA_URL_RE);
  if (!match) return null;
  const mime_type = match[1];
  const data = match[2];
  // Cap raw base64 size (~5 MB per image)
  if (data.length > 7_000_000) return null;
  return { mime_type, data };
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function safeReadRepoFile(relPath: string): string {
  const allowedBase = path.resolve(__dirname);
  const resolved = path.resolve(allowedBase, relPath);
  if (!resolved.startsWith(allowedBase + path.sep)) {
    throw new Error('Invalid file path');
  }
  return fs.readFileSync(resolved, 'utf-8');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const openaiConfigured = Boolean(
      process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'MY_OPENAI_API_KEY'
    );
    res.json({
      ok: true,
      geminiConfigured,
      openaiConfigured,
      mode: IS_PROD ? 'production' : 'development',
    });
  });

  app.get('/api/version', (req, res) => {
    try {
      const channelParam = typeof req.query.channel === 'string' ? req.query.channel : 'stable';
      const channel =
        channelParam === 'beta' || channelParam === 'canary' ? channelParam : 'stable';
      const manifestRaw = safeReadRepoFile('release-manifest.json');
      const manifest = JSON.parse(manifestRaw);
      const selected = manifest.channels?.[channel] ?? manifest.channels?.stable;
      res.json({
        appName: manifest.appName,
        latestVersion: manifest.latestVersion,
        minimumSupportedVersion: manifest.minimumSupportedVersion,
        releaseDate: manifest.releaseDate,
        channel,
        selected,
        updateAvailable: selected?.version !== '1.2.0',
      });
    } catch {
      res.status(500).json({ error: 'Failed to load release manifest.' });
    }
  });

  app.get('/api/build-files', (_req, res) => {
    try {
      const files = [
        {
          id: 'apk-workflow',
          path: '.github/workflows/build-apk.yml',
          label: 'APK Workflow (GitHub)',
          language: 'yaml',
          content: safeReadRepoFile('.github/workflows/build-apk.yml'),
        },
        {
          id: 'capacitor',
          path: 'capacitor.config.json',
          label: 'Capacitor Config',
          language: 'json',
          content: safeReadRepoFile('capacitor.config.json'),
        },
        {
          id: 'gradle',
          path: 'android/app/build.gradle.kts',
          label: 'Android Gradle',
          language: 'kotlin',
          content: safeReadRepoFile('android/app/build.gradle.kts'),
        },
        {
          id: 'podfile',
          path: 'ios/Podfile',
          label: 'iOS Podfile',
          language: 'ruby',
          content: safeReadRepoFile('ios/Podfile'),
        },
        {
          id: 'spm',
          path: 'ios/Package.swift',
          label: 'Swift Package',
          language: 'swift',
          content: safeReadRepoFile('ios/Package.swift'),
        },
        {
          id: 'workflow',
          path: '.github/workflows/release.yml',
          label: 'GitHub Actions',
          language: 'yaml',
          content: safeReadRepoFile('.github/workflows/release.yml'),
        },
        {
          id: 'manifest',
          path: 'release-manifest.json',
          label: 'Rollout Manifest',
          language: 'json',
          content: safeReadRepoFile('release-manifest.json'),
        },
        {
          id: 'env',
          path: '.env.example',
          label: '.env.example',
          language: 'bash',
          content: safeReadRepoFile('.env.example'),
        },
      ];
      res.json({ files });
    } catch {
      res.status(500).json({ error: 'Failed to read build configuration files.' });
    }
  });

  app.post('/api/inbetween/generate', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or switch to the Local Offline Engine.',
      });
      return;
    }

    const first = parseDataUrl(req.body?.firstFrame);
    const last = parseDataUrl(req.body?.lastFrame);
    if (!first || !last) {
      res.status(400).json({
        error: 'Both First Frame and Last Frame must be valid PNG, JPEG, or WebP images (under 5 MB each).',
      });
      return;
    }

    const frameCount = Math.round(clamp(Number(req.body?.frameCount ?? 12), 2, 24));
    const fps = Math.round(clamp(Number(req.body?.fps ?? 12), 4, 30));
    const preserveShape = Boolean(req.body?.preserveShape ?? true);
    const autoAnalyzePrinciples = Boolean(req.body?.autoAnalyzePrinciples ?? false);
    const motionNotes =
      typeof req.body?.motionNotes === 'string'
        ? req.body.motionNotes.slice(0, 300).trim()
        : '';

    const rawPrinciples = Array.isArray(req.body?.principles) ? req.body.principles : [];
    const activePrinciples: Array<{ id: string; weight: number; description: string }> = [];
    for (const item of rawPrinciples) {
      if (item && typeof item.id === 'string' && ALLOWED_PRINCIPLES[item.id]) {
        activePrinciples.push({
          id: item.id,
          weight: clamp(Number(item.weight ?? 0.75), 0.1, 1.0),
          description: ALLOWED_PRINCIPLES[item.id],
        });
      }
    }

    const principlePromptBlock = autoAnalyzePrinciples
      ? `AUTO-ANALYZE MODE ENABLED: Inspect Image 1 and Image 2 closely and AUTOMATICALLY choose the BEST 3 to 4 Disney Principles from this allowed list: ${Object.keys(ALLOWED_PRINCIPLES).join(', ')}. Return them in "recommendedPrinciples" with tuned weights (0.4..1.0) and apply them to the frame schedule!`
      : activePrinciples.length > 0
        ? activePrinciples
            .map(
              (p) => `- ${p.id} (strength ${Math.round(p.weight * 100)}%): ${p.description}`
            )
            .join('\n')
        : '- solid_drawing (strength 100%): Keep crisp proportions and balanced spacing.';

    const systemInstruction = `You are a master 2D animation supervisor and keyframe in-betweening planner.
Analyze the provided FIRST FRAME and LAST FRAME images carefully.
Compute an exact, shape-preserving kinematic and silhouette-morph interpolation schedule for ${frameCount} in-between frames running at ${fps} fps.
Rules:
1. Preserve exact subject silhouette, ink line consistency, colors, and proportions between the First and Last frames.
2. Output strictly ${frameCount} items in the "frames" array, ordered index 1 through ${frameCount}.
3. Keep scaleX * scaleY close to 1.0 whenever applying squash & stretch so total drawing volume stays conserved.
4. Keep "t" progressing smoothly from just above 0 toward just below 1 (anticipation may dip slightly negative around frame 1-2; overshoot may peak slightly above 1 near the final frames).
5. Arc offsets (arcOffsetX, arcOffsetY) are normalized fractions of canvas size (-0.25 to 0.25) where negative arcOffsetY lifts upward in screen space.
6. Return concise, practical animator exposure notes in each frame's "note" field.
7. Include "recommendedPrinciples" with the 3-4 best Disney principle IDs and weights (0.4..1.0) for this specific motion.`;

    const promptText = `Target in-between count: ${frameCount} frames (played between Keyframe A and Keyframe B at ${fps} fps).
Exact shape preservation lock: ${preserveShape ? 'ENABLED — prioritize rigid silhouette integrity and volume conservation.' : 'RELAXED — allow expressive deformation.'}
${motionNotes ? `Animator direction: ${motionNotes}\n` : ''}
Active Disney's 12 Principles of Animation parameters:
${principlePromptBlock}

Compare Image 1 (First Frame / Key A) and Image 2 (Last Frame / Key B). Return the complete JSON kinematic in-between plan so the on-device GPU warp renderer generates crisp, exact shape-preserving frames.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        input: [
          { type: 'image', mime_type: first.mime_type, data: first.data },
          { type: 'image', mime_type: last.mime_type, data: last.data },
          { type: 'text', text: promptText },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              detectedMotion: { type: 'string' },
              arcControlPoint: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                },
                required: ['x', 'y'],
              },
              frames: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    index: { type: 'integer' },
                    t: { type: 'number' },
                    morphWeight: { type: 'number' },
                    arcOffsetX: { type: 'number' },
                    arcOffsetY: { type: 'number' },
                    scaleX: { type: 'number' },
                    scaleY: { type: 'number' },
                    rotationDeg: { type: 'number' },
                    skewX: { type: 'number' },
                    smear: { type: 'number' },
                    secondaryLag: { type: 'number' },
                    note: { type: 'string' },
                  },
                  required: [
                    'index',
                    't',
                    'morphWeight',
                    'arcOffsetX',
                    'arcOffsetY',
                    'scaleX',
                    'scaleY',
                    'rotationDeg',
                    'skewX',
                    'smear',
                    'secondaryLag',
                    'note',
                  ],
                },
              },
              principleBreakdown: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    application: { type: 'string' },
                  },
                  required: ['id', 'application'],
                },
              },
              recommendedPrinciples: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    weight: { type: 'number' },
                  },
                  required: ['id', 'weight'],
                },
              },
            },
            required: [
              'summary',
              'detectedMotion',
              'arcControlPoint',
              'frames',
              'principleBreakdown',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Gemini returned an empty response while planning in-between frames.',
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      const rawFrames = Array.isArray(parsed.frames) ? parsed.frames : [];
      if (rawFrames.length === 0) {
        res.status(502).json({
          error: 'Gemini did not return any in-between frame parameters.',
        });
        return;
      }

      // Sanitize numeric bounds for safe GPU rendering
      const normalizedFrames = Array.from({ length: frameCount }, (_, i) => {
        const src = rawFrames[i] ?? rawFrames[rawFrames.length - 1];
        const fallbackT = (i + 1) / (frameCount + 1);
        return {
          index: i + 1,
          t: clamp(Number(src?.t ?? fallbackT), -0.18, 1.18),
          morphWeight: clamp(Number(src?.morphWeight ?? fallbackT), 0, 1),
          arcOffsetX: clamp(Number(src?.arcOffsetX ?? 0), -0.22, 0.22),
          arcOffsetY: clamp(Number(src?.arcOffsetY ?? 0), -0.28, 0.28),
          scaleX: clamp(Number(src?.scaleX ?? 1), 0.72, 1.35),
          scaleY: clamp(Number(src?.scaleY ?? 1), 0.72, 1.35),
          rotationDeg: clamp(Number(src?.rotationDeg ?? 0), -35, 35),
          skewX: clamp(Number(src?.skewX ?? 0), -0.3, 0.3),
          smear: clamp(Number(src?.smear ?? 0), 0, 0.55),
          secondaryLag: clamp(Number(src?.secondaryLag ?? 0), -0.22, 0.22),
          note: typeof src?.note === 'string' ? src.note.slice(0, 80) : `Frame ${i + 1}`,
        };
      });

      res.json({
        engine: 'gemini-helium',
        summary:
          typeof parsed.summary === 'string'
            ? parsed.summary.slice(0, 400)
            : 'Shape-preserving kinematic plan generated.',
        detectedMotion:
          typeof parsed.detectedMotion === 'string'
            ? parsed.detectedMotion.slice(0, 240)
            : 'Motion trajectory extracted from Keyframes A and B.',
        arcControlPoint: {
          x: clamp(Number(parsed.arcControlPoint?.x ?? 0), -0.3, 0.3),
          y: clamp(Number(parsed.arcControlPoint?.y ?? -0.12), -0.35, 0.35),
        },
        frames: normalizedFrames,
        principleBreakdown: Array.isArray(parsed.principleBreakdown)
          ? parsed.principleBreakdown
              .filter(
                (item: { id?: unknown; application?: unknown }) =>
                  typeof item?.id === 'string' && typeof item?.application === 'string'
              )
              .slice(0, 12)
              .map((item: { id: string; application: string }) => ({
                id: item.id,
                application: item.application.slice(0, 220),
              }))
          : [],
        recommendedPrinciples: Array.isArray(parsed.recommendedPrinciples)
          ? parsed.recommendedPrinciples
              .filter(
                (item: { id?: unknown; weight?: unknown }) =>
                  typeof item?.id === 'string' && Boolean(ALLOWED_PRINCIPLES[item.id])
              )
              .slice(0, 4)
              .map((item: { id: string; weight: number }) => ({
                id: item.id,
                weight: clamp(Number(item.weight ?? 0.78), 0.2, 1),
              }))
          : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      res.status(502).json({
        error: `Gemini in-betweening failed: ${msg}`,
      });
    }
  });

  app.post('/api/inbetween/anime-pencil', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or switch to Local Offline mode.',
      });
      return;
    }

    const first = parseDataUrl(req.body?.firstFrame);
    const last = parseDataUrl(req.body?.lastFrame);
    const mode = req.body?.mode === 'create' ? 'create' : 'inbetween';
    if (mode === 'inbetween' && (!first || !last)) {
      res.status(400).json({
        error: 'Both Keyframe A and Keyframe B must be valid images to draw anime pencil in-betweens.',
      });
      return;
    }

    const frameCount = Math.round(clamp(Number(req.body?.frameCount ?? 5), 2, 10));
    const pencilStyle =
      req.body?.pencilStyle === 'douga' || req.body?.pencilStyle === 'rough-pencil'
        ? req.body.pencilStyle
        : 'genga';
    const motionNotes =
      typeof req.body?.motionNotes === 'string'
        ? req.body.motionNotes.slice(0, 350).trim()
        : '';
    const rawPrinciples = Array.isArray(req.body?.principles) ? req.body.principles : [];
    const activePrinciples = rawPrinciples
      .filter((p: { id?: unknown }) => p && typeof p.id === 'string' && ALLOWED_PRINCIPLES[p.id])
      .slice(0, 4)
      .map((p: { id: string; weight?: unknown }) => `- ${p.id}: ${ALLOWED_PRINCIPLES[p.id]}`)
      .join('\n');

    const systemInstruction = `You are a veteran Japanese anime key animator (genga/douga master).
Instead of melting or cross-fading pixels, you plan EVERY SINGLE frame to be RE-DRAWN by hand with a pencil on animation paper!
For every frame (index 1..${frameCount}), you output:
1. "pose": Exact 2D articulated anime skeleton joints normalized in [0..1, 0..1]:
   - headCenter [x, y], headRadius (0.07..0.14)
   - head: { yaw (-1 left profile .. 0 front .. +1 right profile), pitch (-1 down .. +1 up), tiltDeg (-35..35), eyeOpen (0 blink .. 1 open), lookX (-1..1), lookY (-1..1), mouthOpen (0..1), expression ("neutral"|"happy"|"determined"|"surprised"|"sad"), hairLagX (-0.07..0.07), hairLagY (-0.07..0.07) }
   - neck, chest, pelvis, leftShoulder, leftElbow, leftWrist, rightShoulder, rightElbow, rightWrist, leftHip, leftKnee, leftAnkle, rightHip, rightKnee, rightAnkle (all [x, y] pairs!)
   - leftHand / rightHand: { wristAngleDeg (-90..90 bending wrist!), fingerCurl (0 open .. 1 fist), spread (0..1), gesture ("open"|"fist"|"point"|"wave"|"pinch"|"bend_back") }
   - coatLagX / coatLagY (-0.06..0.06)
2. "strokes" (optional): Extra hand-drawn pencil lines (role: "construction"|"rough"|"clean"|"shade"|"motion") for props, animals, flowing ribbons, close-up bent hands, or speed smear arcs!

Animator Craft Rules:
- ARTICULATE PARTS REALISTICALLY: bend elbows, rotate wrists (wristAngleDeg), curl/splay fingers, turn heads smoothly across yaw with a subtle blink mid-turn, and trail hair/coat slightly behind motion (follow-through)!
- Keep head & limb proportions consistent across all frames (Solid Drawing!).
- Move limbs along smooth curved Arcs with Ease-In/Ease-Out spacing — never rigid straight lines!
- Return concise Bengali or English exposure notes per frame in "note".`;

    const promptText =
      mode === 'create'
        ? `Draw a brand-new ${frameCount}-frame hand-drawn anime pencil animation sequence (${pencilStyle} style).
Action direction: ${motionNotes || 'Expressive anime character waving with bent wrist and turning head'}
${activePrinciples ? `Active Disney Principles:\n${activePrinciples}` : ''}
Output strictly ${frameCount} frames (index 1..${frameCount}) from start pose through articulated breakdown to end pose.`
        : `Inspect Image 1 (Keyframe A) and Image 2 (Keyframe B) like an anime supervisor on a lightbox!
Draw ${frameCount} IN-BETWEEN pencil frames (${pencilStyle} style) that bridge Keyframe A -> Keyframe B naturally by articulating head yaw/tilt, shoulders, elbows, bending wrists/fingers, hair lag, and body weight!
If the images show a non-humanoid subject (animal, hand close-up, sword, object), keep pose optional and emit crisp hand-drawn "strokes" matching the subject in each frame's interpolated pose!
${motionNotes ? `Animator direction: ${motionNotes}\n` : ''}${activePrinciples ? `Active Disney Principles:\n${activePrinciples}\n` : ''}
Output strictly ${frameCount} in-between frames (index 1..${frameCount}) progressing between A and B (do not copy A or B unchanged).`;

    const inputParts: Array<
      { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
    > = [];
    if (first) inputParts.push({ type: 'image', mime_type: first.mime_type, data: first.data });
    if (last) inputParts.push({ type: 'image', mime_type: last.mime_type, data: last.data });
    inputParts.push({ type: 'text', text: promptText });

    const jointSchema = {
      type: 'array',
      items: { type: 'number' },
      minItems: 2,
      maxItems: 2,
    };
    const handSchema = {
      type: 'object',
      properties: {
        wristAngleDeg: { type: 'number' },
        fingerCurl: { type: 'number' },
        spread: { type: 'number' },
        gesture: { type: 'string' },
      },
      required: ['wristAngleDeg', 'fingerCurl', 'spread', 'gesture'],
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        input: inputParts,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              recommendedPrinciples: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    weight: { type: 'number' },
                  },
                  required: ['id', 'weight'],
                },
              },
              frames: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    index: { type: 'integer' },
                    t: { type: 'number' },
                    note: { type: 'string' },
                    pose: {
                      type: 'object',
                      properties: {
                        headCenter: jointSchema,
                        headRadius: { type: 'number' },
                        head: {
                          type: 'object',
                          properties: {
                            yaw: { type: 'number' },
                            pitch: { type: 'number' },
                            tiltDeg: { type: 'number' },
                            eyeOpen: { type: 'number' },
                            lookX: { type: 'number' },
                            lookY: { type: 'number' },
                            mouthOpen: { type: 'number' },
                            expression: { type: 'string' },
                            hairLagX: { type: 'number' },
                            hairLagY: { type: 'number' },
                          },
                          required: [
                            'yaw',
                            'pitch',
                            'tiltDeg',
                            'eyeOpen',
                            'lookX',
                            'lookY',
                            'mouthOpen',
                            'expression',
                            'hairLagX',
                            'hairLagY',
                          ],
                        },
                        neck: jointSchema,
                        chest: jointSchema,
                        pelvis: jointSchema,
                        leftShoulder: jointSchema,
                        leftElbow: jointSchema,
                        leftWrist: jointSchema,
                        leftHand: handSchema,
                        rightShoulder: jointSchema,
                        rightElbow: jointSchema,
                        rightWrist: jointSchema,
                        rightHand: handSchema,
                        leftHip: jointSchema,
                        leftKnee: jointSchema,
                        leftAnkle: jointSchema,
                        rightHip: jointSchema,
                        rightKnee: jointSchema,
                        rightAnkle: jointSchema,
                        coatLagX: { type: 'number' },
                        coatLagY: { type: 'number' },
                      },
                      required: [
                        'headCenter',
                        'headRadius',
                        'head',
                        'neck',
                        'chest',
                        'pelvis',
                        'leftShoulder',
                        'leftElbow',
                        'leftWrist',
                        'leftHand',
                        'rightShoulder',
                        'rightElbow',
                        'rightWrist',
                        'rightHand',
                        'leftHip',
                        'leftKnee',
                        'leftAnkle',
                        'rightHip',
                        'rightKnee',
                        'rightAnkle',
                      ],
                    },
                    strokes: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          points: { type: 'array', items: jointSchema },
                          role: { type: 'string' },
                          width: { type: 'number' },
                          closed: { type: 'boolean' },
                        },
                        required: ['points', 'role'],
                      },
                    },
                  },
                  required: ['index', 't', 'note'],
                },
              },
            },
            required: ['summary', 'frames'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty anime pencil plan.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const rawFrames = Array.isArray(parsed.frames) ? parsed.frames : [];
      if (rawFrames.length === 0) {
        res.status(502).json({ error: 'Gemini did not return any anime pencil frames.' });
        return;
      }

      const sanitizePt = (p: unknown, fx: number, fy: number): [number, number] => {
        if (Array.isArray(p) && p.length >= 2) {
          return [clamp(Number(p[0]), 0.02, 0.98), clamp(Number(p[1]), 0.02, 0.98)];
        }
        return [fx, fy];
      };
      const sanitizeGesture = (g: unknown) => {
        const s = String(g || 'open');
        if (
          s === 'fist' ||
          s === 'point' ||
          s === 'wave' ||
          s === 'pinch' ||
          s === 'bend_back'
        ) {
          return s;
        }
        return 'open';
      };
      const sanitizeExpr = (e: unknown) => {
        const s = String(e || 'neutral');
        if (s === 'happy' || s === 'determined' || s === 'surprised' || s === 'sad') return s;
        return 'neutral';
      };
      const sanitizeRole = (r: unknown) => {
        const s = String(r || 'clean');
        if (s === 'construction' || s === 'rough' || s === 'shade' || s === 'motion') return s;
        return 'clean';
      };

      const normalizedFrames = rawFrames.slice(0, frameCount).map((rf: Record<string, unknown>, idx: number) => {
        const rawPose = rf.pose && typeof rf.pose === 'object' ? (rf.pose as Record<string, unknown>) : null;
        const rawHead = rawPose?.head && typeof rawPose.head === 'object' ? (rawPose.head as Record<string, unknown>) : null;
        const lHand = rawPose?.leftHand && typeof rawPose.leftHand === 'object' ? (rawPose.leftHand as Record<string, unknown>) : null;
        const rHand = rawPose?.rightHand && typeof rawPose.rightHand === 'object' ? (rawPose.rightHand as Record<string, unknown>) : null;

        const pose = rawPose
          ? {
              headCenter: sanitizePt(rawPose.headCenter, 0.5, 0.25),
              headRadius: clamp(Number(rawPose.headRadius ?? 0.11), 0.06, 0.16),
              head: {
                yaw: clamp(Number(rawHead?.yaw ?? 0), -1, 1),
                pitch: clamp(Number(rawHead?.pitch ?? 0), -1, 1),
                tiltDeg: clamp(Number(rawHead?.tiltDeg ?? 0), -35, 35),
                eyeOpen: clamp(Number(rawHead?.eyeOpen ?? 1), 0.05, 1),
                lookX: clamp(Number(rawHead?.lookX ?? 0), -1, 1),
                lookY: clamp(Number(rawHead?.lookY ?? 0), -1, 1),
                mouthOpen: clamp(Number(rawHead?.mouthOpen ?? 0.1), 0, 1),
                expression: sanitizeExpr(rawHead?.expression),
                hairLagX: clamp(Number(rawHead?.hairLagX ?? 0), -0.08, 0.08),
                hairLagY: clamp(Number(rawHead?.hairLagY ?? 0), -0.08, 0.08),
              },
              neck: sanitizePt(rawPose.neck, 0.5, 0.37),
              chest: sanitizePt(rawPose.chest, 0.5, 0.48),
              pelvis: sanitizePt(rawPose.pelvis, 0.5, 0.61),
              leftShoulder: sanitizePt(rawPose.leftShoulder, 0.42, 0.41),
              leftElbow: sanitizePt(rawPose.leftElbow, 0.37, 0.54),
              leftWrist: sanitizePt(rawPose.leftWrist, 0.38, 0.66),
              leftHand: {
                wristAngleDeg: clamp(Number(lHand?.wristAngleDeg ?? 0), -95, 95),
                fingerCurl: clamp(Number(lHand?.fingerCurl ?? 0.2), 0, 1),
                spread: clamp(Number(lHand?.spread ?? 0.4), 0, 1),
                gesture: sanitizeGesture(lHand?.gesture),
              },
              rightShoulder: sanitizePt(rawPose.rightShoulder, 0.58, 0.41),
              rightElbow: sanitizePt(rawPose.rightElbow, 0.63, 0.54),
              rightWrist: sanitizePt(rawPose.rightWrist, 0.62, 0.66),
              rightHand: {
                wristAngleDeg: clamp(Number(rHand?.wristAngleDeg ?? 0), -95, 95),
                fingerCurl: clamp(Number(rHand?.fingerCurl ?? 0.2), 0, 1),
                spread: clamp(Number(rHand?.spread ?? 0.4), 0, 1),
                gesture: sanitizeGesture(rHand?.gesture),
              },
              leftHip: sanitizePt(rawPose.leftHip, 0.45, 0.62),
              leftKnee: sanitizePt(rawPose.leftKnee, 0.44, 0.77),
              leftAnkle: sanitizePt(rawPose.leftAnkle, 0.43, 0.91),
              rightHip: sanitizePt(rawPose.rightHip, 0.55, 0.62),
              rightKnee: sanitizePt(rawPose.rightKnee, 0.56, 0.77),
              rightAnkle: sanitizePt(rawPose.rightAnkle, 0.57, 0.91),
              coatLagX: clamp(Number(rawPose.coatLagX ?? 0), -0.07, 0.07),
              coatLagY: clamp(Number(rawPose.coatLagY ?? 0), -0.07, 0.07),
            }
          : undefined;

        const rawStrokes = Array.isArray(rf.strokes) ? rf.strokes : [];
        const strokes = rawStrokes
          .filter((s: unknown) => s && typeof s === 'object' && Array.isArray((s as { points?: unknown }).points))
          .slice(0, 28)
          .map((s: Record<string, unknown>) => ({
            points: (s.points as unknown[]).slice(0, 24).map((pt) => sanitizePt(pt, 0.5, 0.5)),
            role: sanitizeRole(s.role),
            width: clamp(Number(s.width ?? 2.4), 0.8, 10),
            closed: Boolean(s.closed),
          }));

        return {
          index: idx + 1,
          t: clamp(Number(rf.t ?? (idx + 1) / (frameCount + 1)), 0, 1),
          note: typeof rf.note === 'string' ? rf.note.slice(0, 80) : `Pencil F${idx + 1}`,
          pose,
          strokes: strokes.length > 0 ? strokes : undefined,
        };
      });

      res.json({
        engine: 'gemini-helium',
        style: pencilStyle,
        summary:
          typeof parsed.summary === 'string'
            ? parsed.summary.slice(0, 320)
            : 'Hand-drawn anime pencil sequence ready.',
        frames: normalizedFrames,
        recommendedPrinciples: Array.isArray(parsed.recommendedPrinciples)
          ? parsed.recommendedPrinciples
              .filter(
                (item: { id?: unknown }) =>
                  typeof item?.id === 'string' && Boolean(ALLOWED_PRINCIPLES[item.id])
              )
              .slice(0, 4)
              .map((item: { id: string; weight?: unknown }) => ({
                id: item.id,
                weight: clamp(Number(item.weight ?? 0.78), 0.2, 1),
              }))
          : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      res.status(502).json({ error: `Anime pencil planning failed: ${msg}` });
    }
  });

  app.post('/api/assistant/direct', async (req, res) => {
    const provider = req.body?.provider === 'openai' ? 'openai' : 'gemini';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 800) : '';
    if (!prompt) {
      res.status(400).json({ error: 'Please provide an instruction for the assistant.' });
      return;
    }

    const autoPrinciples = Boolean(req.body?.autoPrinciples ?? true);
    const drawStyle =
      req.body?.drawStyle === 'clean-ink' || req.body?.drawStyle === 'sketch'
        ? req.body.drawStyle
        : 'cel-shaded';
    const rawPrinciples = Array.isArray(req.body?.principles) ? req.body.principles : [];
    const activePrincipleLines = rawPrinciples
      .filter((p: { id?: unknown }) => p && typeof p.id === 'string' && ALLOWED_PRINCIPLES[p.id])
      .slice(0, 4)
      .map((p: { id: string; weight?: unknown }) => `- ${p.id}: ${ALLOWED_PRINCIPLES[p.id]}`)
      .join('\n');

    const state = req.body?.state && typeof req.body.state === 'object' ? req.body.state : {};
    const image = parseDataUrl(req.body?.currentFrame);

    const systemInstruction = `You are KomaFlow AI Director — an expert 2D animator and vector illustrator built inside the studio canvas.
The user can talk to you in Bengali (বাংলা), Banglish, or English. Always reply concisely in the SAME language the user used.
Your job is to:
A) ${autoPrinciples ? `AUTOMATICALLY ANALYZE the user's direction and select the BEST 3–4 Disney Principles from: ${Object.keys(ALLOWED_PRINCIPLES).join(', ')}. Return them in "recommendedPrinciples" with weights (0.4..1.0) and a brief explanation in "principleReason"!` : `Follow the user's active Disney Principles below.`}
B) TRANSLATE every user direction into clean, rich, well-composed JSON actions on a DEDICATED AI layer (never overwriting existing user layers)!
C) Produce HIGH-QUALITY, polished artwork — NEVER ugly primitive single dots!
${!autoPrinciples && activePrincipleLines ? `\nActive Disney Principles:\n${activePrincipleLines}\n` : ''}
Preferred art style: ${drawStyle}.

Available action types:
1. High-Quality Drawing & Vector Illustration:
   - "draw_shape": { shape: "circle"|"rect"|"triangle"|"star"|"line"|"heart"|"arrow"|"cloud"|"ground"|"sun"|"tree"|"house"|"cat"|"dog"|"bird"|"car"|"character", x (0.08..0.92), y (0.08..0.92), size (0.14..0.52), color (hex), fill (true|false) }
     NOTE: Our renderer draws these as rich, cel-shaded, multi-layered studio illustrations with shadows, gradients, foliage, facial expressions, and glossy highlights! Prefer these for known subjects (dog, cat, bird, tree, house, car, character, sun, cloud, ground, bouncing ball, heart, star).
   - "draw_vector": { paths: Array<{ points: Array<[x,y]> (normalized 0..1, 3–12 smooth curve points), fill?: hex, stroke?: hex, width?: number (2..8), closed?: boolean, smooth?: boolean }> }
     Use this when drawing custom subjects (flowers, mountains, boats, swords, faces, dynamic poses, motion lines, speed arcs) with crisp overlapping layers (back shadow → base fill → highlight → ink details)!
   - "draw_anime_sequence": { animeMotion: "wave_turn"|"head_turn"|"wrist_bend"|"punch"|"jump"|"walk"|"dance", count (4..10), pencilStyle: "genga"|"douga"|"rough-pencil" }
     PREFER THIS whenever the user asks for hand-drawn anime/pencil animation, bending hands/wrists, raising arms, turning heads, waving, punching, dancing, or walking! It draws TRUE frame-by-frame articulated Japanese anime pencil keyframes (genga/douga) with bending elbows, rotating wrists, curling fingers, turning heads (front→3/4→profile), blinking, and flowing hair lag!
   - "draw_text": { text, bubbleStyle: "none"|"speech"|"thought"|"burst"|"banner", x (0.1..0.9), y (0.1..0.9), color (hex), size (24..120 px) }
2. Frame-by-frame blocking & timing:
   - "block_poses": { steps: Array<{ frameIndex (1-based), note, duration (1..6), dx (-0.45..0.45), dy (-0.45..0.45), scale (0.6..1.5), flipX?, clear? }> } — use the selected Disney Principles mathematically in dy/dx/scale/duration (anticipation dip, parabolic arc, squash/stretch on contact, slow-in/out holds)!
   - "add_frames": { count (1..12) }
   - "duplicate_frame": { count (1..6) }
   - "delete_frame": { frameIndex? }
   - "goto_frame": { frameIndex (1-based) }
   - "set_frame_duration": { frameIndex?, duration (1..12) }
   - "set_fps": { fps (4..30) }
   - "play_animation": { playing: true|false }
   - "toggle_onion_skin": { enabled: true|false }
   - "toggle_motion_arc": { enabled: true|false }
   - "generate_inbetweens": { count (2..16), notes? }
3. Studio controls:
   - "set_brush": { brushKind, color?, size?, opacity?, stabilizer? }
   - "set_paper_color": { color (hex) }
   - "transform_layer": { dx, dy }
   - "add_layer", "clear_layer", "flip_layer_x", "flip_layer_y", "invert_layer"
   - "set_color_grade": { gradePreset: "warm"|"cool"|"noir"|"cinematic"|"vivid"|"reset" }
   - "open_mode": { mode: "studio"|"gallery"|"inbetween"|"principles"|"grade"|"engine"|"build" }
   - "export_modal": { enabled: true }

Rules:
- For scenes, compose multiple layered elements harmoniously (e.g., ground at y=0.82, sun at x=0.82 y=0.18, cloud at x=0.25 y=0.22, tree/house/character balanced with staging!).
- Never include markdown or code fences; return strict valid JSON matching the schema.`;

    const contextText = `Current Studio State:
- Frames total: ${Number(state.frameCount) || 2}
- Active frame: ${(Number(state.activeFrameIndex) || 0) + 1}
- FPS: ${Number(state.fps) || 12}
- Canvas: ${Number(state.canvasWidth) || 960}x${Number(state.canvasHeight) || 640}
- Brush: ${state.brushKind || 'pen'}, color ${state.brushColor || '#000000'}, size ${Number(state.brushSize) || 14}
- Layers: ${Number(state.layersCount) || 2}
- Playing: ${Boolean(state.isPlaying)}
- Onion Skin: ${Boolean(state.showOnionSkin)}

User Direction:
${prompt}`;

    let fellBackFromOpenAI = false;
    if (provider === 'openai') {
      const openaiKey = process.env.OPENAI_API_KEY;
      if (openaiKey && openaiKey !== 'MY_OPENAI_API_KEY') {
        try {
          const oaRes = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${openaiKey}`,
            },
            body: JSON.stringify({
              model: 'gpt-4o-mini',
              response_format: { type: 'json_object' },
              messages: [
                {
                  role: 'system',
                  content:
                    systemInstruction +
                    '\nReturn JSON strictly as: { "reply": string, "actions": Array<{ "type": string, ... }> }',
                },
                { role: 'user', content: contextText },
              ],
            }),
          });
          const oaJson = (await oaRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
            error?: { message?: string };
          };
          if (oaRes.ok) {
            const rawText = oaJson.choices?.[0]?.message?.content?.trim();
            if (rawText) {
              const parsed = JSON.parse(rawText);
              res.json({
                reply:
                  typeof parsed.reply === 'string' && parsed.reply.trim()
                    ? parsed.reply.trim().slice(0, 400)
                    : 'Done.',
                actions: Array.isArray(parsed.actions) ? parsed.actions.slice(0, 20) : [],
                recommendedPrinciples: Array.isArray(parsed.recommendedPrinciples)
                  ? parsed.recommendedPrinciples
                      .filter(
                        (item: { id?: unknown }) =>
                          typeof item?.id === 'string' && Boolean(ALLOWED_PRINCIPLES[item.id])
                      )
                      .slice(0, 4)
                      .map((item: { id: string; weight?: unknown }) => ({
                        id: item.id,
                        weight: clamp(Number(item.weight ?? 0.78), 0.2, 1),
                      }))
                  : undefined,
                principleReason:
                  typeof parsed.principleReason === 'string'
                    ? parsed.principleReason.slice(0, 260)
                    : undefined,
              });
              return;
            }
          }
          // Fall through seamlessly to Gemini on OpenAI billing/quota/API errors
          fellBackFromOpenAI = true;
        } catch {
          fellBackFromOpenAI = true;
        }
      } else {
        fellBackFromOpenAI = true;
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or switch to Offline mode.',
      });
      return;
    }

    const inputParts: Array<{ type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }> = [];
    if (image) {
      inputParts.push({ type: 'image', mime_type: image.mime_type, data: image.data });
    }
    inputParts.push({ type: 'text', text: contextText });

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        input: inputParts,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              principleReason: { type: 'string' },
              recommendedPrinciples: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    weight: { type: 'number' },
                  },
                  required: ['id', 'weight'],
                },
              },
              actions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string' },
                    count: { type: 'integer' },
                    frameIndex: { type: 'integer' },
                    duration: { type: 'integer' },
                    fps: { type: 'integer' },
                    playing: { type: 'boolean' },
                    enabled: { type: 'boolean' },
                    notes: { type: 'string' },
                    brushKind: { type: 'string' },
                    color: { type: 'string' },
                    size: { type: 'number' },
                    opacity: { type: 'number' },
                    stabilizer: { type: 'number' },
                    shape: { type: 'string' },
                    paths: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          points: {
                            type: 'array',
                            items: {
                              type: 'array',
                              items: { type: 'number' },
                            },
                          },
                          fill: { type: 'string' },
                          stroke: { type: 'string' },
                          width: { type: 'number' },
                          closed: { type: 'boolean' },
                          smooth: { type: 'boolean' },
                        },
                        required: ['points'],
                      },
                    },
                    x: { type: 'number' },
                    y: { type: 'number' },
                    fill: { type: 'boolean' },
                    text: { type: 'string' },
                    bubbleStyle: { type: 'string' },
                    dx: { type: 'number' },
                    dy: { type: 'number' },
                    mode: { type: 'string' },
                    gradePreset: { type: 'string' },
                    animeMotion: { type: 'string' },
                    pencilStyle: { type: 'string' },
                    steps: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          frameIndex: { type: 'integer' },
                          note: { type: 'string' },
                          duration: { type: 'integer' },
                          dx: { type: 'number' },
                          dy: { type: 'number' },
                          scale: { type: 'number' },
                          flipX: { type: 'boolean' },
                          clear: { type: 'boolean' },
                        },
                        required: ['frameIndex', 'note'],
                      },
                    },
                  },
                  required: ['type'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty assistant response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const actions = Array.isArray(parsed.actions) ? parsed.actions.slice(0, 20) : [];
      const baseReply =
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim().slice(0, 400)
          : 'Done.';
      res.json({
        reply: fellBackFromOpenAI
          ? `${baseReply}\n(ChatGPT ক্রেডিট না থাকায় অটোমেটিক Gemini দিয়ে করা হয়েছে)`
          : baseReply,
        actions,
        recommendedPrinciples: Array.isArray(parsed.recommendedPrinciples)
          ? parsed.recommendedPrinciples
              .filter(
                (item: { id?: unknown }) =>
                  typeof item?.id === 'string' && Boolean(ALLOWED_PRINCIPLES[item.id])
              )
              .slice(0, 4)
              .map((item: { id: string; weight?: unknown }) => ({
                id: item.id,
                weight: clamp(Number(item.weight ?? 0.78), 0.2, 1),
              }))
          : undefined,
        principleReason:
          typeof parsed.principleReason === 'string'
            ? parsed.principleReason.slice(0, 260)
            : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      res.status(502).json({ error: `Assistant failed: ${msg}` });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KomaFlow Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

const OUTPUT_WIDTH = 1011;
const OUTPUT_HEIGHT = 638;

const DEFAULT_SETTINGS = {
  brightness: 10,
  contrast: 120,
  saturation: 20,
  sharpen: 35,
  shadowLift: 22,
  grayscale: false,
};

const state = {
  settings: { ...DEFAULT_SETTINGS },
  sides: {
    front: createSideState("front"),
    back: createSideState("back"),
  },
};

function createSideState(side) {
  return {
    side,
    image: null,
    imageBitmap: null,
    points: [],
    draggingPoint: -1,
    displayRect: null,
    editorCanvas: document.getElementById(`${side}EditorCanvas`),
    outputCanvas: document.getElementById(`${side}OutputCanvas`),
    printImage: document.getElementById(`${side}PrintImage`),
    input: document.getElementById(`${side}Input`),
  };
}

function initialize() {
  bindControls();
  Object.values(state.sides).forEach(setupSide);
  drawEmptyOutputs();
}

function bindControls() {
  const controls = [
    ["brightness", (v) => `${v}`],
    ["contrast", (v) => `${v}%`],
    ["saturation", (v) => `${v}%`],
    ["sharpen", (v) => `${v}%`],
    ["shadowLift", (v) => `${v}`],
  ];

  controls.forEach(([id, format]) => {
    const input = document.getElementById(id);
    const value = document.getElementById(`${id}Value`);
    input.addEventListener("input", () => {
      state.settings[id] = Number(input.value);
      value.textContent = format(input.value);
      renderAllLoadedSides();
    });
  });

  document.getElementById("grayscale").addEventListener("change", (event) => {
    state.settings.grayscale = event.target.checked;
    renderAllLoadedSides();
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    state.settings = { ...DEFAULT_SETTINGS };
    Object.entries(DEFAULT_SETTINGS).forEach(([key, value]) => {
      const element = document.getElementById(key);
      if (element.type === "checkbox") {
        element.checked = Boolean(value);
      } else {
        element.value = String(value);
        const label = document.getElementById(`${key}Value`);
        if (label) {
          label.textContent =
            key === "contrast" || key === "saturation" || key === "sharpen"
              ? `${value}%`
              : `${value}`;
        }
      }
    });
    renderAllLoadedSides();
  });

  document.getElementById("renderAllBtn").addEventListener("click", renderAllLoadedSides);
  document.getElementById("printBtn").addEventListener("click", () => window.print());

  document.querySelectorAll("[data-download]").forEach((button) => {
    button.addEventListener("click", () => downloadSide(button.dataset.download));
  });

  document.querySelectorAll("[data-rotate]").forEach((button) => {
    button.addEventListener("click", async () => rotateSide(button.dataset.rotate));
  });
}

function setupSide(sideState) {
  sideState.input.addEventListener("change", async (event) => {
    const [file] = event.target.files || [];
    if (!file) {
      return;
    }

    const image = await loadImage(file);
    const normalizedImage = await normalizeLandscapeImage(image);
    sideState.image = normalizedImage;
    sideState.imageBitmap = await createImageBitmap(normalizedImage);
    sideState.points = createDefaultPoints(normalizedImage.width, normalizedImage.height);
    renderEditor(sideState);
    renderSide(sideState);
  });

  const canvas = sideState.editorCanvas;

  canvas.addEventListener("pointerdown", (event) => {
    if (!sideState.image) {
      return;
    }
    const { x, y } = getCanvasPosition(canvas, event);
    const pointIndex = findPointAtPosition(sideState, x, y);
    if (pointIndex >= 0) {
      sideState.draggingPoint = pointIndex;
      canvas.setPointerCapture(event.pointerId);
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    if (sideState.draggingPoint < 0 || !sideState.image) {
      return;
    }
    const { x, y } = getCanvasPosition(canvas, event);
    movePoint(sideState, sideState.draggingPoint, x, y);
    renderEditor(sideState);
    renderSide(sideState);
  });

  const stopDragging = (event) => {
    if (sideState.draggingPoint >= 0) {
      canvas.releasePointerCapture?.(event.pointerId);
    }
    sideState.draggingPoint = -1;
  };

  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);
}

function drawEmptyOutputs() {
  Object.values(state.sides).forEach((sideState) => {
    const editorCtx = sideState.editorCanvas.getContext("2d");
    const outputCtx = sideState.outputCanvas.getContext("2d");
    drawPlaceholder(editorCtx, sideState.editorCanvas, "上传身份证照片后，在这里拖动四个角");
    drawPlaceholder(outputCtx, sideState.outputCanvas, "生成后的扫描件会显示在这里");
    updatePrintPreview(sideState);
  });
}

function drawPlaceholder(ctx, canvas, text) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f8f5ef";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#8b7767";
  ctx.font = "24px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
}

function createDefaultPoints(width, height) {
  const insetX = width * 0.12;
  const insetY = height * 0.18;
  return [
    { x: insetX, y: insetY },
    { x: width - insetX, y: insetY },
    { x: width - insetX, y: height - insetY },
    { x: insetX, y: height - insetY },
  ];
}

async function normalizeLandscapeImage(image) {
  if (image.width >= image.height) {
    return image;
  }

  return rotateImageElement(image);
}

async function rotateSide(side) {
  const sideState = state.sides[side];
  if (!sideState.image) {
    alert("请先上传图片。");
    return;
  }

  const rotatedImage = await rotateImageElement(sideState.image);
  sideState.image = rotatedImage;
  sideState.imageBitmap = await createImageBitmap(rotatedImage);
  sideState.points = createDefaultPoints(rotatedImage.width, rotatedImage.height);
  renderEditor(sideState);
  renderSide(sideState);
}

function rotateImageElement(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.height;
  canvas.height = image.width;
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  return loadImageFromDataUrl(canvas.toDataURL("image/png"));
}

function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });
}

function renderEditor(sideState) {
  const { editorCanvas, image, points } = sideState;
  const ctx = editorCanvas.getContext("2d");
  ctx.clearRect(0, 0, editorCanvas.width, editorCanvas.height);

  const scale = Math.min(editorCanvas.width / image.width, editorCanvas.height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  const offsetX = (editorCanvas.width - drawWidth) / 2;
  const offsetY = (editorCanvas.height - drawHeight) / 2;
  sideState.displayRect = { offsetX, offsetY, scale, drawWidth, drawHeight };

  ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);

  const screenPoints = points.map((point) => ({
    x: offsetX + point.x * scale,
    y: offsetY + point.y * scale,
  }));

  ctx.strokeStyle = "#275c4f";
  ctx.lineWidth = 3;
  ctx.beginPath();
  screenPoints.forEach((point, index) => {
    if (index === 0) {
      ctx.moveTo(point.x, point.y);
    } else {
      ctx.lineTo(point.x, point.y);
    }
  });
  ctx.closePath();
  ctx.stroke();

  screenPoints.forEach((point, index) => {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(point.x, point.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d46d3b";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#2d241d";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(index + 1), point.x, point.y);
  });
}

function getCanvasPosition(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

function findPointAtPosition(sideState, x, y) {
  if (!sideState.displayRect) {
    return -1;
  }
  return sideState.points.findIndex((point) => {
    const screenX = sideState.displayRect.offsetX + point.x * sideState.displayRect.scale;
    const screenY = sideState.displayRect.offsetY + point.y * sideState.displayRect.scale;
    return Math.hypot(screenX - x, screenY - y) <= 16;
  });
}

function movePoint(sideState, pointIndex, canvasX, canvasY) {
  const { offsetX, offsetY, scale, drawWidth, drawHeight } = sideState.displayRect;
  const clampedX = clamp(canvasX, offsetX, offsetX + drawWidth);
  const clampedY = clamp(canvasY, offsetY, offsetY + drawHeight);

  sideState.points[pointIndex] = {
    x: (clampedX - offsetX) / scale,
    y: (clampedY - offsetY) / scale,
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function renderAllLoadedSides() {
  Object.values(state.sides).forEach((sideState) => {
    if (sideState.image) {
      renderSide(sideState);
    }
  });
}

function renderSide(sideState) {
  if (!sideState.imageBitmap) {
    return;
  }

  const baseImage = rectifyImage(sideState.imageBitmap, sideState.points, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  const processed = processImage(baseImage, OUTPUT_WIDTH, OUTPUT_HEIGHT, state.settings);
  const ctx = sideState.outputCanvas.getContext("2d");
  ctx.putImageData(processed, 0, 0);
  updatePrintPreview(sideState);
}

function rectifyImage(sourceBitmap, points, width, height) {
  const tempCanvas = document.createElement("canvas");
  tempCanvas.width = sourceBitmap.width;
  tempCanvas.height = sourceBitmap.height;
  const tempCtx = tempCanvas.getContext("2d", { willReadFrequently: true });
  tempCtx.drawImage(sourceBitmap, 0, 0);
  const source = tempCtx.getImageData(0, 0, sourceBitmap.width, sourceBitmap.height);
  const output = new ImageData(width, height);

  for (let y = 0; y < height; y += 1) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x += 1) {
      const u = x / (width - 1);
      const srcPos = bilinearMap(points, u, v);
      const rgba = sampleBilinear(source, srcPos.x, srcPos.y);
      const idx = (y * width + x) * 4;
      output.data[idx] = rgba[0];
      output.data[idx + 1] = rgba[1];
      output.data[idx + 2] = rgba[2];
      output.data[idx + 3] = 255;
    }
  }

  return output;
}

function bilinearMap(points, u, v) {
  const [p0, p1, p2, p3] = points;
  return {
    x:
      p0.x * (1 - u) * (1 - v) +
      p1.x * u * (1 - v) +
      p2.x * u * v +
      p3.x * (1 - u) * v,
    y:
      p0.y * (1 - u) * (1 - v) +
      p1.y * u * (1 - v) +
      p2.y * u * v +
      p3.y * (1 - u) * v,
  };
}

function sampleBilinear(imageData, x, y) {
  const clampedX = clamp(x, 0, imageData.width - 1);
  const clampedY = clamp(y, 0, imageData.height - 1);
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = Math.min(imageData.width - 1, x0 + 1);
  const y1 = Math.min(imageData.height - 1, y0 + 1);
  const fx = clampedX - x0;
  const fy = clampedY - y0;

  const c00 = getPixel(imageData, x0, y0);
  const c10 = getPixel(imageData, x1, y0);
  const c01 = getPixel(imageData, x0, y1);
  const c11 = getPixel(imageData, x1, y1);

  return [0, 1, 2].map((channel) => {
    const top = c00[channel] * (1 - fx) + c10[channel] * fx;
    const bottom = c01[channel] * (1 - fx) + c11[channel] * fx;
    return top * (1 - fy) + bottom * fy;
  });
}

function getPixel(imageData, x, y) {
  const idx = (y * imageData.width + x) * 4;
  return [
    imageData.data[idx],
    imageData.data[idx + 1],
    imageData.data[idx + 2],
    imageData.data[idx + 3],
  ];
}

function processImage(imageData, width, height, settings) {
  const output = new ImageData(new Uint8ClampedArray(imageData.data), width, height);
  applyAdjustments(output.data, settings);

  if (settings.sharpen > 0) {
    const sharpened = sharpenImage(output, settings.sharpen / 100);
    output.data.set(sharpened.data);
  }

  return output;
}

function applyAdjustments(data, settings) {
  const contrastFactor = settings.contrast / 100;
  const saturationFactor = settings.saturation / 100;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    r = liftShadow(r, settings.shadowLift);
    g = liftShadow(g, settings.shadowLift);
    b = liftShadow(b, settings.shadowLift);

    r += settings.brightness;
    g += settings.brightness;
    b += settings.brightness;

    const gray = 0.299 * r + 0.587 * g + 0.114 * b;
    r = gray + (r - gray) * saturationFactor;
    g = gray + (g - gray) * saturationFactor;
    b = gray + (b - gray) * saturationFactor;

    r = (r - 128) * contrastFactor + 128;
    g = (g - 128) * contrastFactor + 128;
    b = (b - 128) * contrastFactor + 128;

    if (settings.grayscale) {
      const bw = gray > 168 ? 255 : gray;
      r = bw;
      g = bw;
      b = bw;
    }

    data[i] = clamp(Math.round(r), 0, 255);
    data[i + 1] = clamp(Math.round(g), 0, 255);
    data[i + 2] = clamp(Math.round(b), 0, 255);
  }
}

function liftShadow(value, amount) {
  const normalized = value / 255;
  const lifted = Math.pow(normalized, 1 - amount / 100) * 255;
  return Math.max(value, lifted);
}

function sharpenImage(imageData, amount) {
  const { width, height, data } = imageData;
  const output = new ImageData(width, height);
  const kernel = [
    0,
    -amount,
    0,
    -amount,
    1 + amount * 4,
    -amount,
    0,
    -amount,
    0,
  ];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;

      for (let ky = -1; ky <= 1; ky += 1) {
        for (let kx = -1; kx <= 1; kx += 1) {
          const pixelX = clamp(x + kx, 0, width - 1);
          const pixelY = clamp(y + ky, 0, height - 1);
          const weight = kernel[(ky + 1) * 3 + (kx + 1)];
          const idx = (pixelY * width + pixelX) * 4;
          r += data[idx] * weight;
          g += data[idx + 1] * weight;
          b += data[idx + 2] * weight;
        }
      }

      const outIdx = (y * width + x) * 4;
      output.data[outIdx] = clamp(Math.round(r), 0, 255);
      output.data[outIdx + 1] = clamp(Math.round(g), 0, 255);
      output.data[outIdx + 2] = clamp(Math.round(b), 0, 255);
      output.data[outIdx + 3] = 255;
    }
  }

  return output;
}

function updatePrintPreview(sideState) {
  sideState.printImage.src = sideState.outputCanvas.toDataURL("image/png");
}

function downloadSide(side) {
  const sideState = state.sides[side];
  if (!sideState.image) {
    alert("请先上传图片并生成扫描件。");
    return;
  }

  const link = document.createElement("a");
  link.href = sideState.outputCanvas.toDataURL("image/png");
  link.download = `id-card-${side}.png`;
  link.click();
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = reject;
    image.src = url;
  });
}

initialize();

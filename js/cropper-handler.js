/**
 * cropper-handler.js — Camera/Gallery/Paste Image Loading + Cropper.js Precision Cropping
 */
const CropperHandler = (() => {
  let cropper = null;
  let originalDataUrl = null;
  let onConfirmCallback = null;

  const modal = () => document.getElementById('cropModal');
  const targetImg = () => document.getElementById('cropTargetImg');

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function compressDataUrl(dataUrl, maxWidth = 1280, quality = 0.85) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function openCropModal(dataUrl, onConfirm) {
    originalDataUrl = dataUrl;
    onConfirmCallback = onConfirm;

    const imgEl = targetImg();
    if (cropper) {
      cropper.destroy();
      cropper = null;
    }

    imgEl.src = dataUrl;
    modal().style.display = 'flex';

    imgEl.onload = () => {
      if (typeof window.Cropper !== 'function') {
        // Fallback if CDN failed
        closeModal();
        compressDataUrl(dataUrl).then((res) => onConfirm && onConfirm(res));
        return;
      }
      cropper = new window.Cropper(imgEl, {
        viewMode: 1,
        dragMode: 'move',
        autoCropArea: 0.85,
        responsive: true,
        restore: false,
        guides: true,
        center: true,
        highlight: true,
        cropBoxMovable: true,
        cropBoxResizable: true,
        toggleDragModeOnDblclick: false
      });
    };
  }

  function reopenLastImage(onConfirm) {
    if (originalDataUrl) {
      openCropModal(originalDataUrl, onConfirm);
    }
  }

  function closeModal() {
    if (cropper) {
      cropper.destroy();
      cropper = null;
    }
    modal().style.display = 'none';
  }

  function confirmCrop() {
    if (!cropper) {
      closeModal();
      return;
    }
    const canvas = cropper.getCroppedCanvas({
      maxWidth: 1280,
      maxHeight: 1600,
      fillColor: '#FFFFFF',
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high'
    });
    const croppedUrl = canvas ? canvas.toDataURL('image/jpeg', 0.86) : originalDataUrl;
    const cb = onConfirmCallback;
    closeModal();
    if (cb) cb(croppedUrl);
  }

  function initControls() {
    document.getElementById('closeCropModalBtn').addEventListener('click', closeModal);
    document.getElementById('cropRotateBtn').addEventListener('click', () => {
      if (cropper) cropper.rotate(90);
    });
    document.getElementById('cropResetBtn').addEventListener('click', () => {
      if (cropper) cropper.reset();
    });
    document.getElementById('cropConfirmBtn').addEventListener('click', confirmCrop);
  }

  return {
    readFileAsDataUrl,
    compressDataUrl,
    openCropModal,
    reopenLastImage,
    closeModal,
    initControls
  };
})();

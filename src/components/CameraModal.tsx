import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, RotateCcw, Upload, Check, ShieldAlert } from 'lucide-react';
import type { CapturedPhoto, LocationCoords } from '../types/tracker';
import { makeId } from '../lib/storage';

interface CameraModalProps {
  isOpen: boolean;
  ownerId: string;
  currentLocation: LocationCoords | null;
  onClose: () => void;
  onSavePhoto: (photo: CapturedPhoto) => void;
}

export function CameraModal({
  isOpen,
  ownerId,
  currentLocation,
  onClose,
  onSavePhoto,
}: CameraModalProps) {
  const [step, setStep] = useState<'permission' | 'preview' | 'captured'>('permission');
  const [error, setError] = useState('');
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [source, setSource] = useState<'camera' | 'upload'>('camera');
  const [caption, setCaption] = useState('');
  const [attachLocation, setAttachLocation] = useState(Boolean(currentLocation));

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setStep('permission');
      setError('');
      setCapturedUrl(null);
      setCaption('');
      setSource('camera');
    } else {
      setAttachLocation(Boolean(currentLocation));
    }
    return () => {
      stopCameraStream();
    };
  }, [isOpen, currentLocation]);

  useEffect(() => {
    if (step === 'preview' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [step]);

  if (!isOpen) return null;

  const handleRequestCamera = async () => {
    setError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not available in this browser. You can choose a photo from your device instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setSource('camera');
      setStep('preview');
    } catch {
      setError(
        'Camera permission was declined or no camera device was detected. You can retry or upload an image manually.',
      );
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const maxWidth = 960;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);

    stopCameraStream();
    setCapturedUrl(dataUrl);
    setSource('camera');
    setStep('captured');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Please choose an image smaller than 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        stopCameraStream();
        setCapturedUrl(reader.result);
        setSource('upload');
        setError('');
        setStep('captured');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    if (!capturedUrl) return;
    const photo: CapturedPhoto = {
      id: makeId('photo'),
      ownerId,
      dataUrl: capturedUrl,
      caption: caption.trim() || 'Safety check-in photo',
      capturedAt: Date.now(),
      coords:
        attachLocation && currentLocation
          ? {
              lat: currentLocation.lat,
              lng: currentLocation.lng,
              address: currentLocation.address,
            }
          : undefined,
      source,
    };
    onSavePhoto(photo);
    onClose();
  };

  const handleClose = () => {
    stopCameraStream();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1000] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-blue-600" aria-hidden="true" />
            <h2 id="camera-modal-title" className="text-base font-bold text-slate-900">
              Optional Photo Check-in
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {step === 'permission' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 text-sm">
                  <p className="font-semibold text-blue-950">Explicit camera permission required</p>
                  <p className="text-blue-800/90 leading-relaxed">
                    SafePin never accesses your camera automatically. Click below to allow a one-time preview, or choose an image from your device. Photos are saved only when you confirm.
                  </p>
                </div>
              </div>

              {error && (
                <p className="text-sm text-red-600 font-medium" role="alert">
                  {error}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={handleRequestCamera}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Allow Camera & Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Upload Image</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    stopCameraStream();
                    setStep('permission');
                  }}
                  className="py-2.5 px-4 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  className="py-2.5 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Capture Photo</span>
                </button>
              </div>
            </div>
          )}

          {step === 'captured' && capturedUrl && (
            <div className="space-y-4">
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                <img
                  src={capturedUrl}
                  alt="Captured safety check-in preview"
                  className="w-full h-full object-cover"
                />
              </div>

              <div>
                <label htmlFor="photo-caption" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Caption (optional)
                </label>
                <input
                  id="photo-caption"
                  type="text"
                  maxLength={120}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="e.g. Arrived at Union Station"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {currentLocation && (
                <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachLocation}
                    onChange={(e) => setAttachLocation(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>
                    Attach current location tag ({currentLocation.address})
                  </span>
                </label>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCapturedUrl(null);
                    setStep('permission');
                  }}
                  className="py-2.5 px-4 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Retake</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="py-2.5 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Save to Gallery</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

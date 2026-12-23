import React, { useState } from 'react';
import { Lock, MapPin, Camera, MessageSquare } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { SafePinLogo } from './SafePinLogo';

const AUTH_HERO_IMAGE = '/src/assets/images/auth_hero_map_1797916360722.jpg';

interface AuthScreenProps {
  shareRequestId?: string | null;
}

export function AuthScreen({ shareRequestId }: AuthScreenProps) {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup was blocked by the browser. Please allow popups and try again.');
      } else {
        setError('Could not sign in with Google right now. Please try again.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] flex items-center justify-center p-4 sm:p-6 lg:p-8">
      <div className="w-full max-w-5xl bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)]">
        {/* Left visual panel */}
        <div className="relative lg:col-span-6 min-h-[280px] lg:min-h-[580px] flex flex-col justify-between overflow-hidden bg-slate-900">
          <img
            src={AUTH_HERO_IMAGE}
            alt="Aerial view of a bright modern waterfront city"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-blue-950/55 to-blue-950/35" />

          <div className="relative z-10 p-7 sm:p-9">
            <SafePinLogo size="lg" inverted />
          </div>

          <div className="relative z-10 p-7 sm:p-9 space-y-6">
            <div className="space-y-2.5 max-w-md">
              <h1
                className="text-2xl sm:text-3xl font-bold text-white leading-tight tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                {shareRequestId
                  ? 'A friend invited you to approve live location sharing.'
                  : 'Permission-based GPS tracking powered by secure links.'}
              </h1>
              <p className="text-sm sm:text-base text-blue-100/90 leading-relaxed">
                Send a unique SMS invitation link, collect live GPS only after explicit approval, and view active friends on Google Maps with instant stop control.
              </p>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/15 text-sm text-blue-50/95">
              <div className="flex items-center gap-2.5">
                <MessageSquare className="w-4 h-4 text-blue-300 shrink-0" aria-hidden="true" />
                <span>Unique, unguessable invitation links sent by SMS</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-blue-300 shrink-0" aria-hidden="true" />
                <span>No GPS coordinates are collected without consent</span>
              </div>
              <div className="flex items-center gap-2.5">
                <MapPin className="w-4 h-4 text-blue-300 shrink-0" aria-hidden="true" />
                <span>Real-time Google Maps updates with instant stop button</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Camera className="w-4 h-4 text-blue-300 shrink-0" aria-hidden="true" />
                <span>Optional camera check-ins with explicit permission</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Google Sign-In panel */}
        <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-between bg-white">
          <div className="my-auto space-y-7 max-w-sm mx-auto w-full">
            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                {shareRequestId ? 'Verify identity to continue' : 'Sign in to SafePin'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {shareRequestId
                  ? 'Sign in with Google so we can securely verify you before showing the location-sharing permission screen. Your GPS will not be requested automatically.'
                  : 'Sign in with your Google account to send secure SMS location requests, receive real-time accept or reject alerts, and view approved live locations on Google Maps.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={isSigningIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>{isSigningIn ? 'Signing in…' : 'Sign in with Google'}</span>
            </button>

            {error && (
              <p className="text-sm text-red-600 font-medium" role="alert">
                {error}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 pt-6 leading-relaxed">
            Secured with Firebase Authentication and strict Cloud Firestore security rules. You can revoke location access or stop sharing anytime.
          </p>
        </div>
      </div>
    </div>
  );
}

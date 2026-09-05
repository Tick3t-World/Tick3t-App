import { motion } from 'framer-motion';
import { VideoText, SafeFrame, SceneLayout } from '@/lib/video';
import { useEffect, useState } from 'react';

export function Scene3() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 800),
      setTimeout(() => setPhase(2), 1600),
      setTimeout(() => setPhase(3), 2400),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden z-10 flex flex-col justify-center">
      {/* Background drifting glow (Scene specific) */}
      <motion.div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[150vmin] h-[150vmin] rounded-full z-0"
        style={{
          background: 'radial-gradient(circle, rgba(22,163,74,0.15) 0%, transparent 70%)',
        }}
        initial={{ scale: 0.8 }}
        animate={{ scale: 1.2 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 6, repeat: Infinity, repeatType: "reverse" }}
      />

      {/* Persistent glowing ticket shape behind text using the actual logo */}
      <motion.div
        className="absolute right-[-15vmin] top-1/2 -translate-y-1/2 w-[80vmin] h-[100vmin] z-0"
        initial={{ x: '100%', rotate: 20, opacity: 0 }}
        animate={{ x: 0, rotate: -10, opacity: 0.15 }}
        exit={{ x: '100%', opacity: 0 }}
        transition={{ type: "spring", stiffness: 60, damping: 20 }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/ticket-logo.png`}
          alt="Ticket background"
          className="w-full h-full object-contain filter drop-shadow-[0_0_30px_rgba(22,163,74,0.8)] mix-blend-screen"
        />
      </motion.div>

      <SafeFrame>
        <SceneLayout layout="stack" style={{ justifyContent: 'center' }}>
          <div className="flex flex-col gap-[6vmin] z-10 w-[85%] pl-[4vmin]">
            
            <FeatureRow 
              title="Digital Tickets" 
              subtitle="Secure & Instant" 
              isVisible={phase >= 1} 
              delay={0}
            />
            <FeatureRow 
              title="Party Animals" 
              subtitle="See who's going" 
              isVisible={phase >= 2} 
              delay={0}
            />
            <FeatureRow 
              title="Exclusive Access" 
              subtitle="VIP experiences" 
              isVisible={phase >= 3} 
              delay={0}
            />

          </div>
        </SceneLayout>
      </SafeFrame>
    </div>
  );
}

function FeatureRow({ title, subtitle, isVisible, delay }: { title: string, subtitle: string, isVisible: boolean, delay: number }) {
  return (
    <motion.div
      className="flex flex-col gap-[1vmin]"
      initial={{ opacity: 0, x: -50 }}
      animate={isVisible ? { opacity: 1, x: 0 } : { opacity: 0, x: -50 }}
      exit={{ opacity: 0, x: -50 }}
      transition={{ type: "spring", stiffness: 100, damping: 15, delay }}
    >
      <VideoText scale="heading" as="h3" className="font-display font-bold text-primary-light drop-shadow-md">
        {title}
      </VideoText>
      <VideoText scale="body" as="p" className="font-body text-text-secondary">
        {subtitle}
      </VideoText>
    </motion.div>
  );
}

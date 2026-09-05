import { motion } from 'framer-motion';
import { VideoText, SafeFrame, SceneLayout } from '@/lib/video';

export function Scene1() {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden z-10">
      
      {/* Background drifting element (Scene specific) */}
      <motion.div
        className="absolute w-[150vw] h-[150vw] rounded-full border border-primary/20"
        initial={{ scale: 0.8, opacity: 0, rotate: 0 }}
        animate={{ scale: 1.5, opacity: 1, rotate: 45 }}
        exit={{ opacity: 0, scale: 2 }}
        transition={{ duration: 4.5, ease: "linear" }}
      />

      <SafeFrame>
        <SceneLayout layout="center">
          {/* Official Tick3t ticket/check icon */}
          <motion.div
            className="relative z-10 w-[40vmin] h-[40vmin] mb-[5vmin] shadow-[0_0_80px_rgba(34,197,94,0.3)] rounded-[3rem]"
            initial={{ y: -200, opacity: 0, rotateX: 60, scale: 0.8 }}
            animate={{ y: 0, opacity: 1, rotateX: 0, scale: 1 }}
            exit={{ scale: 1.5, opacity: 0, filter: "blur(20px)", rotateY: 90 }}
            transition={{ type: "spring", stiffness: 120, damping: 20, delay: 0.2 }}
          >
            <img 
              src={`${import.meta.env.BASE_URL}images/ticket-logo.png`}
              alt="Tick3t ticket check logo" 
              className="w-full h-full object-contain rounded-[15%]"
            />
          </motion.div>

          {/* Typography */}
          <div className="z-10 flex flex-col items-center gap-[2vmin]">
            <motion.div
              initial={{ opacity: 0, y: 20, filter: "blur(10px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -50, scale: 0.8 }}
              transition={{ duration: 0.8, delay: 0.8 }}
            >
              <VideoText 
                scale="display"
                as="h1"
                className="font-display font-black text-transparent bg-clip-text bg-gradient-to-r from-primary-light to-accent-light uppercase tracking-tighter"
              >
                DISCOVER
              </VideoText>
            </motion.div>
            
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, y: 30 }}
              transition={{ duration: 0.8, delay: 1.4 }}
            >
              <VideoText 
                scale="heading"
                as="h2"
                className="font-body font-medium text-text-secondary tracking-widest uppercase text-center"
              >
                Your Next Event
              </VideoText>
            </motion.div>
          </div>
        </SceneLayout>
      </SafeFrame>
    </div>
  );
}

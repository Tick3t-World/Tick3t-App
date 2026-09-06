import { motion } from 'framer-motion';
import { VideoText, SafeFrame, SceneLayout } from '@/lib/video';

export function Scene4() {
  return (
    <div className="relative w-full h-full overflow-hidden flex flex-col items-center justify-center z-10">
      
      <SafeFrame>
        <SceneLayout layout="center">
          <div className="flex flex-col items-center justify-center gap-[6vmin] z-10 w-full text-center">
            
            {/* The Ticket Logo (Checkmark) */}
            <motion.div
              className="w-[25vmin] h-[25vmin]"
              initial={{ scale: 0, rotate: -15, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ type: "spring", stiffness: 150, damping: 20, delay: 0.2 }}
            >
              <img 
                src={`${import.meta.env.BASE_URL}images/ticket-logo.png`}
                alt="Tick3t Verified"
                className="w-full h-full object-contain"
              />
            </motion.div>

            {/* CTA Text */}
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -30 }}
              transition={{ duration: 0.6, delay: 0.6 }}
              className="flex flex-col gap-[2vmin] items-center px-[8vmin]"
            >
              <VideoText 
                scale="heading"
                as="h2"
                className="font-display font-bold text-white lowercase tracking-tight drop-shadow-md"
              >
                one app. every moment.
              </VideoText>
            </motion.div>

            {/* Wordmark logo */}
            <motion.div
              className="mt-[4vmin] w-[50vmin] h-[12vmin]"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.8, delay: 1 }}
            >
              <img 
                src={`${import.meta.env.BASE_URL}images/tick3t-wordmark.png`}
                alt="Tick3t"
                className="w-full h-full object-contain brightness-0 invert drop-shadow-md"
              />
            </motion.div>

          </div>
        </SceneLayout>
      </SafeFrame>
    </div>
  );
}

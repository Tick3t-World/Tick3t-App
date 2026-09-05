import { motion } from 'framer-motion';
import { VideoText, SafeFrame, SceneLayout } from '@/lib/video';

export function Scene2() {
  return (
    <div className="relative w-full h-full overflow-hidden flex flex-col items-center justify-center z-10">
      
      <SafeFrame>
        <SceneLayout layout="center">
          <div className="flex flex-col items-center justify-center gap-[4vmin] z-10 w-full">
            {/* Split Text Entrance */}
            <motion.div
              className="flex flex-col items-center overflow-hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -50 }}
              transition={{ duration: 0.1 }}
            >
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "-100%" }}
                transition={{ type: "spring", stiffness: 100, damping: 20, delay: 0.1 }}
              >
                <VideoText 
                  scale="heading"
                  as="h2"
                  className="font-display font-bold text-white uppercase tracking-tight text-center"
                >
                  NEVER MISS OUT
                </VideoText>
              </motion.div>
            </motion.div>

            <motion.div
              className="overflow-hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.5, filter: "blur(10px)" }}
              transition={{ duration: 0.1 }}
            >
              <motion.div
                initial={{ y: "-100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", stiffness: 100, damping: 20, delay: 0.4 }}
              >
                <VideoText 
                  scale="display"
                  as="h1"
                  className="font-display font-black text-transparent bg-clip-text bg-gradient-to-br from-primary-light to-accent-light uppercase tracking-tighter text-center leading-none"
                >
                  AGAIN
                </VideoText>
              </motion.div>
            </motion.div>

            {/* Wordmark Logo appearing from bottom */}
            <motion.div
              className="mt-[8vmin] w-[60vmin] h-[15vmin]"
              initial={{ opacity: 0, y: 50, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 1.2, filter: "blur(10px)" }}
              transition={{ duration: 0.8, type: "spring", delay: 1.2 }}
            >
              <img 
                src={`${import.meta.env.BASE_URL}images/tick3t-wordmark.png`}
                alt="Tick3t Wordmark"
                className="w-full h-full object-contain"
              />
            </motion.div>
          </div>
        </SceneLayout>
      </SafeFrame>
    </div>
  );
}

import { motion } from 'framer-motion';
import { VideoText, SafeFrame, SceneLayout } from '@/lib/video';

export function Scene1() {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden z-10">
      
      {/* Restrained Branding Element */}
      <motion.div
        className="absolute top-[8vmin] left-[8vmin] w-[25vmin]"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: -30 }}
        transition={{ duration: 0.8, delay: 0.2 }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/tick3t-wordmark.png`}
          alt="Tick3t" 
          className="w-full h-full object-contain drop-shadow-md brightness-0 invert"
        />
      </motion.div>

      <SafeFrame>
        <SceneLayout layout="center">
          {/* Conversational Typography */}
          <div className="z-10 flex flex-col items-start w-full px-[8vmin] gap-[1vmin]">
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 50, filter: "blur(5px)" }}
              transition={{ duration: 0.8, delay: 0.6, type: "spring", damping: 25 }}
            >
              <VideoText 
                scale="display"
                as="p"
                className="font-display font-medium text-white/90 lowercase tracking-tight"
              >
                found the perfect
              </VideoText>
            </motion.div>
            
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 50, filter: "blur(5px)" }}
              transition={{ duration: 0.8, delay: 0.9, type: "spring", damping: 25 }}
            >
              <VideoText 
                scale="display"
                as="h1"
                className="font-display font-black text-white lowercase tracking-tighter leading-none drop-shadow-xl"
              >
                night out.
              </VideoText>
            </motion.div>
          </div>
        </SceneLayout>
      </SafeFrame>
    </div>
  );
}

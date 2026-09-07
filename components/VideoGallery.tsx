
import React, { useEffect, useState } from 'react';
import { SavedVideo, Language } from '../types';
import { getAllVideos, deleteVideo } from '../services/videoStorage';

interface VideoGalleryProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
}

const VideoGallery: React.FC<VideoGalleryProps> = ({ isOpen, onClose, language }) => {
  const [videos, setVideos] = useState<SavedVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<SavedVideo | null>(null);
  const isRtl = language === 'ar';

  useEffect(() => {
    if (isOpen) {
      loadVideos();
    }
  }, [isOpen]);

  const loadVideos = async () => {
    const vids = await getAllVideos();
    setVideos(vids);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm(isRtl ? 'هل أنت متأكد من حذف هذا التسجيل؟' : 'Are you sure you want to delete this recording?')) {
      await deleteVideo(id);
      loadVideos();
      if (selectedVideo?.id === id) setSelectedVideo(null);
    }
  };

  const handleDownload = (video: SavedVideo, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = URL.createObjectURL(video.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lahja_recording_${new Date(video.timestamp).toISOString().slice(0,10)}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 z-[200] bg-black/95 backdrop-blur-xl flex flex-col ${isRtl ? 'rtl' : 'ltr'}`}>
      
      {/* Header */}
      <div className="h-20 flex items-center justify-between px-8 border-b border-white/10 bg-zinc-900/50">
        <h2 className="text-xl font-black text-white flex items-center gap-3">
           <i className="fas fa-film text-emerald-500"></i>
           {isRtl ? 'معرض التسجيلات' : 'Recording Gallery'}
        </h2>
        <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all flex items-center justify-center">
           <i className="fas fa-times"></i>
        </button>
      </div>

      <div className="flex-1 flex overflow-hidden">
         {/* List */}
         <div className={`${selectedVideo ? 'hidden lg:block w-1/3' : 'w-full'} p-6 overflow-y-auto custom-scrollbar border-r border-white/5`}>
            {videos.length === 0 ? (
               <div className="h-full flex flex-col items-center justify-center text-zinc-500 gap-4">
                  <i className="fas fa-video-slash text-4xl opacity-50"></i>
                  <p>{isRtl ? 'لا توجد تسجيلات محفوظة' : 'No saved recordings'}</p>
               </div>
            ) : (
               <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-4">
                  {videos.map(vid => (
                     <div 
                        key={vid.id} 
                        onClick={() => setSelectedVideo(vid)}
                        className={`group relative aspect-video rounded-2xl overflow-hidden cursor-pointer border-2 transition-all ${selectedVideo?.id === vid.id ? 'border-emerald-500 shadow-emerald-500/20 shadow-lg' : 'border-white/5 hover:border-white/20'}`}
                     >
                        <img src={vid.thumbnailUrl} className="w-full h-full object-cover" alt="thumbnail" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent p-4 flex flex-col justify-end">
                           <div className="flex justify-between items-end">
                              <div>
                                 <p className="text-white font-bold text-sm">{new Date(vid.timestamp).toLocaleDateString()}</p>
                                 <p className="text-zinc-400 text-xs font-mono">{new Date(vid.timestamp).toLocaleTimeString()}</p>
                              </div>
                              <span className="bg-black/50 backdrop-blur-md px-2 py-1 rounded-md text-[10px] text-white font-mono border border-white/10">
                                 {vid.duration}
                              </span>
                           </div>
                        </div>
                        {/* Play Overlay */}
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20">
                           <div className="w-12 h-12 rounded-full bg-emerald-500 flex items-center justify-center text-white shadow-lg scale-90 group-hover:scale-100 transition-transform">
                              <i className="fas fa-play"></i>
                           </div>
                        </div>
                     </div>
                  ))}
               </div>
            )}
         </div>

         {/* Player */}
         {selectedVideo && (
            <div className="flex-1 bg-black flex flex-col items-center justify-center p-8 relative">
               <div className="w-full max-w-4xl aspect-video bg-zinc-900 rounded-3xl overflow-hidden shadow-2xl border border-white/10 relative group">
                  <video 
                     src={URL.createObjectURL(selectedVideo.blob)} 
                     controls 
                     autoPlay 
                     className="w-full h-full object-contain"
                  />
               </div>
               
               <div className="mt-8 flex gap-4">
                  <button 
                     onClick={(e) => handleDownload(selectedVideo, e)}
                     className="px-8 py-3 bg-white text-black rounded-xl font-black text-sm hover:bg-zinc-200 transition-all flex items-center gap-2"
                  >
                     <i className="fas fa-download"></i> {isRtl ? 'تحميل' : 'Download'}
                  </button>
                  <button 
                     onClick={(e) => handleDelete(selectedVideo.id, e)}
                     className="px-8 py-3 bg-rose-500/10 text-rose-500 border border-rose-500/20 rounded-xl font-black text-sm hover:bg-rose-500 hover:text-white transition-all flex items-center gap-2"
                  >
                     <i className="fas fa-trash"></i> {isRtl ? 'حذف' : 'Delete'}
                  </button>
               </div>
            </div>
         )}
      </div>
    </div>
  );
};

export default VideoGallery;

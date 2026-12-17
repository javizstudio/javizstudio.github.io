/**
 * The data model, shared by every module.
 *
 * Everything is plain data and treated as immutable: functions return new objects and never
 * change their arguments. That keeps `stateAt(scene, t)` pure (seek anywhere, any order) and
 * lets caches compare by identity (`===`), like the Clojure version did with `identical?`.
 */

                                    
/** [x, y, z]. Typed as number[] so points built with map() need no casts. */
                            
/** A point given by the user: [x, y] or [x, y, z]. */
                             
/** Colour components 0..1. */
                           
/** "blue" (a palette name), "#58C4DD" or [r, g, b]. */
                                            

/** A mobject id. The Clojure keywords :c and ::watermark become "c" and "clanim.brand/watermark". */
                        

                                                                                                        

/** Fields every mobject has, plus whatever its kind adds. */
                          
             
            
            
                
                  
                                                  
               
            
                                                         
                  
                    
                  
                       
                       
          
                  
                   
                   
            
                          
                 
                 
                  
                        
                
                
                
                    
                    
                
          
                       
            
                 
                     
 

/** :texture values: an image URL, a checkerboard, computed pixels or a video frame source. */
                         
          
                                                     
                                                                                              
                                  
                        

                         
                                
              
                
               
               
              
                     
 

                                                                                   

                        
            
                    
                  
                
                       
                     
 

/** (state, t) -> mobject, or undefined to hide it. For the camera id it returns a Camera. */
                                                    

/** [id, targetId, opts, t0]: a traced path. */
                                                               

                        
                            
                 
               
                           
                       
                  
                                                                         
                           
                     
 

                                           
/** A name ("smooth", "linear", "there-and-back", ...) or a function. */
                                   

/** An animation: f(stateWhenTheStepBegan, easedAlpha) -> state. */
                       
                                    
              
                     
 

/** One step of a scene (play, wait, add, ...). */
                       
              
                
              
                     
 

/** Steps may be nested in arrays to any depth; null/undefined/false are ignored. */
                                                              

                                                         

                        
                
                   
                       
                   
                 
                                            
                                                                       
                                 
                                   
                     
 

/** Directions for layout: "up", "ul", ... or a vector. */
                                                                                                     

export const families=['Speed and time','Percentage change','Linear equations','Differentiation','Combinations','Cube painting'];
export function generate(f:number,l:number){
  const pick=()=>Math.floor(Math.random()*10)+3;
  const x=pick(),y=pick(),z=pick(),v=5*x;
  const cases:[string,number,string][][]=[
    [[`Travel ${v*y} km in ${y} hours. Speed in km/h?`,v,'Distance ÷ time'],
     [`At ${v} km/h how many minutes for ${v*y} km?`,60*y,'Distance ÷ speed × 60'],
     [`Two trains at ${v} and ${5*z} km/h approach from ${(v+5*z)*y} km apart. Hours until they meet?`,y,'Divide distance by the sum of speeds']],
    [[`Find ${x}% of ${100*y}.`,x*y,'Multiply by percent and divide by 100'],
     [`After a ${x}% increase the price is ${(100+x)*y}. Original price?`,100*y,'Divide by the growth multiplier'],
     [`A price of ${10000*z} rises ${x}% then falls ${y}%. Final price?`,z*(100+x)*(100-y),'Apply the two percentage multipliers in order']],
    [[`Solve ${y}x = ${x*y}`,x,'Divide both sides by the coefficient'],
     [`Solve ${y}x + ${z} = ${x*y+z}`,x,'Subtract the constant and divide'],
     [`Solve ${y+2}(x + ${z}) = 2x + ${x*y+(y+2)*z}`,x,'Expand, collect x terms and divide']],
    [[`Differentiate ${x}t at t = ${y}.`,x,'The derivative of a linear term is its coefficient'],
     [`Slope of ${x}t² at t = ${y}?`,2*x*y,'Use 2at'],
     [`Slope of ${x}t³ + ${z}t at t = ${y}?`,3*x*y*y+z,'Use 3at² + b']],
    [[`Ordered pairs of distinct people from ${x}?`,x*(x-1),'Multiply n by n − 1'],
     [`Unordered pairs from ${x} people?`,x*(x-1)/2,'Divide ordered pairs by two'],
     [`Committees of three from ${x+2} people?`,(x+2)*(x+1)*x/6,'Divide ordered triples by six']],
    [[`Cut a cube into ${x} pieces per edge. Total small cubes?`,x**3,'Cube the edge count'],
     [`Paint all faces before cutting ${x} pieces per edge. How many unpainted cubes?`,(x-2)**3,'Remove the outer layers then cube'],
     [`Paint a cube then cut ${x} pieces per edge. How many cubes have exactly one painted face?`,6*(x-2)**2,'Count face interiors across six faces']]
  ];
  return cases[f][l];
}

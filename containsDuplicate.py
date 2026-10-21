
def containsDuplicate( nums: list[int]) -> bool:

      # key value hashmap 
      # a set

      unique_set = set()

      for num in nums:
        if num in unique_set:
          return True
        else:
          unique_set.add(num)
          #comment
          #print(1)
          #comment


      return False

print(containsDuplicate([1,2,3,1]))